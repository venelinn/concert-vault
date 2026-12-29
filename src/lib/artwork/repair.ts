// Keeps artwork rows and cached files consistent (writes only inside the data directory).
// - Rows whose cached image is missing are deleted; for artist images the lookup is reset so the
//   next "Fetch" downloads them again; local images come back on the next sync.
// - Band member photos (spec 017) whose file is missing lose their photo (the Commons file name stays),
//   so the next "Fetch" downloads it again.
// - Cached files no row refers to (orphans) are removed. Show images (spec 013) and member photos count
//   as referenced (research M9).

import { existsSync, readdirSync, rmSync } from "node:fs"
import path from "node:path"
import { artworkDir, type Db } from "../db/connection.ts"
import { stmt } from "../db/statements.ts"
import { CACHE_VERSION, cachePath, existingCachePath } from "./process.ts"

export function repairArtworkCache(db: Db): { removedRows: number; removedFiles: number } {
  const rows = stmt(db, "SELECT id, cache_key, artist_key FROM artwork").all() as { id: string; cache_key: string; artist_key: string | null }[]
  const broken = rows.filter((r) => !existingCachePath(r.cache_key, "sm"))
  const resetArtists = new Set<string>()
  for (const r of broken) {
    stmt(db, "DELETE FROM artwork WHERE id = ?").run(r.id)
    if (r.artist_key) resetArtists.add(r.artist_key)
  }
  for (const key of resetArtists) stmt(db, "UPDATE artist_lookup SET looked_up_at = NULL WHERE artist_key = ? AND pinned = 0").run(key)

  const members = stmt(db, "SELECT id, artist_key, photo_cache_key FROM band_member WHERE photo_cache_key IS NOT NULL").all() as { id: string; artist_key: string; photo_cache_key: string }[]
  const lostPhotos = members.filter((m) => !existingCachePath(m.photo_cache_key, "sm"))
  for (const m of lostPhotos) {
    // A lost upload of the owner's can't be fetched again: the member goes back to the online photo.
    stmt(
      db,
      "UPDATE band_member SET photo_source = NULLIF(photo_source, 'manual'), photo_cache_key = NULL, photo_width = NULL, photo_height = NULL, photo_placeholder = NULL, photo_color = NULL WHERE id = ?",
    ).run(m.id)
    stmt(db, "UPDATE artist_lookup SET members_checked_at = NULL WHERE artist_key = ?").run(m.artist_key)
  }
  const shows = stmt(db, "SELECT cache_key FROM show_artwork").all() as { cache_key: string }[]

  const live = new Set([
    ...rows.filter((r) => !broken.includes(r)).map((r) => r.cache_key),
    ...members.filter((m) => !lostPhotos.includes(m)).map((m) => m.photo_cache_key),
    ...shows.map((r) => r.cache_key),
  ])
  let removedFiles = 0
  const dir = artworkDir()
  let entries: string[] = []
  try {
    entries = readdirSync(dir)
  } catch {
    entries = []
  }
  for (const name of entries) {
    const m = /^([0-9a-f-]{36})-(sm|lg)(\.v\d+)?\.webp$/.exec(name)
    // Orphans are removed; an older-version file only once its current version exists.
    const current = name.endsWith(`.v${CACHE_VERSION}.webp`)
    if (m && (!live.has(m[1]) || (!current && existsSync(cachePath(m[1], m[2] as "sm" | "lg"))))) {
      rmSync(path.join(dir, name), { force: true })
      removedFiles++
    }
  }
  return { removedRows: broken.length, removedFiles }
}
