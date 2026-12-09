// Chapters: the concert-chapters app can also write chapters into the video itself. Concert Vault
// only reads the file again afterwards (the same read a scan does), so the song list shows at once
// instead of after the next scan. The video is never written from here.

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
