// Chapters: the concert-chapters app can also write chapters into the video itself. Concert Vault
// only reads the file again afterwards (the same read a scan does), so the song list shows at once
// instead of after the next scan. The video is never written from here.

import { stat } from "node:fs/promises"
import path from "node:path"
import type { Db } from "../db/connection.ts"
import { stmt } from "../db/statements.ts"
import { probeVideo } from "../scan/probe.ts"
import { namedChapters } from "../setlist.ts"

/** Stores the video's own named chapters, if it has any now. Returns how many were stored. */
export async function adoptFileChapters(db: Db, concertId: string, relPath: string, absPath: string): Promise<number> {
  const probe = await probeVideo(absPath).catch(() => null)
  const chapters = probe?.quality.chapters ? namedChapters({ chapters: probe.quality.chapters }) : null
  if (!chapters) return 0
  stmt(db, "UPDATE media_file SET chapters = ? WHERE concert_id = ? AND rel_path = ?").run(JSON.stringify(chapters), concertId, relPath)
  return chapters.length
}

/**
 * The concert-chapters app converted the video to MKV (every stream copied as it is) and the owner
 * moved the original to the Trash. Points the same media_file row at the MKV, so its id, and with it
 * playback progress and watch history, stays as it was. A concert that is a single loose file is
 * renamed with it. Returns false when the row or the new file isn't there.
 */
export async function adoptConvertedFile(db: Db, concertId: string, oldRelPath: string, newRelPath: string, newAbsPath: string): Promise<boolean> {
  const info = await stat(newAbsPath).catch(() => null)
  if (!info?.isFile()) return false
  const format = path.extname(newRelPath).slice(1).toUpperCase()
  const moved = stmt(db, "UPDATE media_file SET rel_path = ?, format = ?, bytes = ? WHERE concert_id = ? AND rel_path = ?").run(
    newRelPath,
    format,
    info.size,
    concertId,
    oldRelPath,
  )
  if (moved.changes === 0) return false
  stmt(db, "UPDATE concert SET rel_path = ? WHERE id = ? AND kind = 'file' AND rel_path = ?").run(newRelPath, concertId, oldRelPath)
  // The concert's format and size, as a scan works them out: the format holding the most bytes.
  const files = stmt(db, "SELECT format, bytes FROM media_file WHERE concert_id = ?").all(concertId) as { format: string; bytes: number }[]
  const byFormat = new Map<string, number>()
  for (const f of files) byFormat.set(f.format, (byFormat.get(f.format) ?? 0) + f.bytes)
  const main = [...byFormat.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
  if (main) stmt(db, "UPDATE concert SET format = ?, total_bytes = ? WHERE id = ?").run(main, files.reduce((sum, f) => sum + f.bytes, 0), concertId)
  return true
}
