// Measures backdrops for spec 009 (sharpness, brightness, side bars) from the cached small image in the
// data directory, and stores the result on the artwork row. Reads only the cache: media files are never
// opened (Principle IV). Images re-made since their last measurement are measured again.

import sharp from "sharp"
import type { Db } from "../db/connection.ts"
import { stmt } from "../db/statements.ts"
import { currentCheck, measureGray, type BackdropCheck } from "./backdrop-grade.ts"
import { existingCachePath } from "./process.ts"
import { versionOf } from "./repo.ts"
import { resolvedBackdrops } from "../stats/backdrops.ts"

/** Width the cached image is reduced to before measuring (the thresholds are calibrated on this). */
export const MEASURE_WIDTH = 480

export async function measureCached(cacheKey: string, version: string): Promise<BackdropCheck | null> {
  const file = existingCachePath(cacheKey, "sm")
  if (!file) return null
  try {
    const { data, info } = await sharp(file).greyscale().resize({ width: MEASURE_WIDTH }).raw().toBuffer({ resolveWithObject: true })
    return { v: version, ...measureGray(new Uint8Array(data), info.width, info.height) }
  } catch {
    return null
  }
}

/** Measures the given artwork rows that have no measurement for their current image. Returns how many were measured. */
export async function checkBackdrops(db: Db, artworkIds: Iterable<string>): Promise<number> {
  const ids = [...new Set(artworkIds)]
  if (ids.length === 0) return 0
  const get = stmt(db, "SELECT id, cache_key, placeholder, backdrop_check FROM artwork WHERE id = ?")
  const save = stmt(db, "UPDATE artwork SET backdrop_check = ? WHERE id = ?")
  let measured = 0
  for (const id of ids) {
    const row = get.get(id) as { id: string; cache_key: string; placeholder: string; backdrop_check: string | null } | undefined
    if (!row) continue
    const version = versionOf(row.placeholder)
    if (currentCheck(row.backdrop_check, version)) continue
    const check = await measureCached(row.cache_key, version)
    if (!check) continue
    save.run(JSON.stringify(check), row.id)
    measured++
  }
  return measured
}

const running = globalThis as unknown as { __cvMeasuring?: Promise<number> }

/**
 * Measures every backdrop in use that has no measurement yet (one run at a time). Called after a sync
 * and an online fetch, and in the background by Home, so "Featured tonight" and Backdrop quality grade
 * with measurements, not size alone.
 */
export function measureBackdropsInUse(db: Db): Promise<number> {
  running.__cvMeasuring ??= checkBackdrops(
    db,
    resolvedBackdrops(db).list.flatMap((b) => (b.row ? [b.row.id] : [])),
  ).finally(() => {
    running.__cvMeasuring = undefined
  })
  return running.__cvMeasuring
}
