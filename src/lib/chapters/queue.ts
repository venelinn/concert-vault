// Settings → Chapters: concert videos that have no song list yet (no named chapters, no
// one-file-per-song folder), so the owner can see what is left to do.

import { effective, effectiveTitle, listMediaFiles, type ConcertRow } from "../db/concerts.ts"
import type { Db } from "../db/connection.ts"
import { stmt } from "../db/statements.ts"
import { buildSetlist } from "../setlist.ts"
import { MIN_VIDEO_SECONDS, mainVideo } from "./tool.ts"

export type QueueItem = { id: string; artist: string | null; title: string | null; venue: string | null; date: string | null; durationSeconds: number | null }

export function videosWithoutSongs(db: Db): QueueItem[] {
  const rows = stmt(
    db,
    `SELECT * FROM concert
     WHERE media_type = 'video' AND status <> 'missing' AND content_type IS NULL
       AND (duration_seconds >= ? OR EXISTS (SELECT 1 FROM media_file m WHERE m.concert_id = concert.id AND m.chapters IS NOT NULL))
     ORDER BY sort_artist, sort_date`,
  ).all(MIN_VIDEO_SECONDS) as ConcertRow[]
  const out: QueueItem[] = []
  for (const row of rows) {
    const files = listMediaFiles(db, row.id)
    if (!mainVideo(files) || buildSetlist(files)) continue
    const e = effective(row)
    out.push({ id: row.id, artist: e.artist, title: effectiveTitle(row), venue: e.venue, date: e.date, durationSeconds: row.duration_seconds })
  }
  return out
}
