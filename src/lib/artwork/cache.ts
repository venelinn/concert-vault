// Artwork cache housekeeping. The only place (with the rest of src/lib/artwork) allowed to write
// or delete files — and only inside the data directory (Principle IV, FR-034).

import { readdir, rm } from "node:fs/promises"
import path from "node:path"
import { artworkDir } from "../db/connection.ts"

/** Deletes every cached size of the given artwork cache keys. */
export async function deleteCachedArtwork(cacheKeys: string[]): Promise<void> {
  if (cacheKeys.length === 0) return
  const dir = artworkDir()
  const wanted = new Set(cacheKeys)
  let entries: string[] = []
  try {
    entries = await readdir(dir)
  } catch {
    return
  }
  await Promise.all(
    entries
      .filter((name) => wanted.has(name.split("-").slice(0, 5).join("-")))
      .map((name) => rm(path.join(dir, name), { force: true })),
  )
}
