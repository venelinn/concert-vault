// "Most played songs" (spec 011 US5): an automatic playlist of the songs the owner reached most often,
// each in the concert where it was played most. Built from watch history; not editable.

import type { Db } from "../db/connection.ts"
import type { PlaylistItem } from "../db/playlists.ts"
import { stmt } from "../db/statements.ts"
import { concertSongs, findSong } from "./songs.ts"

export const MOST_PLAYED_ID = "most-played"
const LIMIT = 50

export function mostPlayedSongs(db: Db, limit = LIMIT): PlaylistItem[] {
  const rows = stmt(
    db,
    `SELECT s.concert_id, w.song_key, MIN(w.title) AS title, COUNT(*) AS plays, MAX(s.started_at) AS last
     FROM watch_session_song w JOIN watch_session s ON s.id = w.session_id
     JOIN concert c ON c.id = s.concert_id AND c.status = 'present'
     GROUP BY s.concert_id, w.song_key
     ORDER BY plays DESC, last DESC`,
  ).all() as { concert_id: string; song_key: string; title: string; plays: number; last: string }[]
  const files = stmt(db, "SELECT id, rel_path, bytes, duration_seconds, chapters FROM media_file WHERE concert_id = ?")
  const items: PlaylistItem[] = []
  const seen = new Set<string>()
  for (const r of rows) {
    if (items.length >= limit) break
    // The same song from another concert counts once: its most played version.
    if (seen.has(r.song_key)) continue
    const song = findSong(concertSongs(files.all(r.concert_id) as Parameters<typeof concertSongs>[0]), { songKey: r.song_key })
    if (!song) continue
    seen.add(r.song_key)
    items.push({ concertId: r.concert_id, fileId: song.fileId, songKey: song.songKey, title: song.title, start: song.start, seconds: song.seconds, addedAt: r.last })
  }
  return items
}
