// Keeps artwork rows and cached files consistent (writes only inside the data directory).
// - Rows whose cached image is missing are deleted; for artist images the lookup is reset so the
//   next "Fetch" downloads them again; local images come back on the next sync.
// - Cached files no row refers to (orphans) are removed.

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

  const live = new Set(rows.filter((r) => !broken.includes(r)).map((r) => r.cache_key))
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
