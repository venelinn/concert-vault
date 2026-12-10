// GET /index (spec 007 contracts/viewing-sessions.md): what a paired TV needs to search, suggest and
// build "On this day" / "Recently watched" by itself. Same song rules as the playlist the TV plays
// (toPlayableFile: named chapters, or one song per file). Never paths, sources or notes.
import { createHash } from "node:crypto"
import type { Db } from "../db/connection.ts"
import type { MediaFileRow } from "../db/concerts.ts"
import { stmt } from "../db/statements.ts"
import { playCounts } from "../history/sessions.ts"
import { tvPlaylist } from "./playlist.ts"
import { toPlayableFile, type ConcertSummary, type PlayableFile } from "./present.ts"

export type IndexSong = { f: number; s: number; e: number | null; t: string }
export type IndexConcert = {
  id: string
  artist: string | null
  title: string | null
  date: string | null
  venue: string | null
  city: string | null
  poster: string | null
  playCount: number
  lastPlayedAt: string | null
  songs: IndexSong[]
}
export type CatalogIndex = { version: string; concerts: IndexConcert[] }

/** Songs of a playlist with where each one ends (the next song in the file, else the file's end). */
export function indexSongs(playlist: PlayableFile[]): IndexSong[] {
  const songs: IndexSong[] = []
  playlist.forEach((file, f) => {
    if (file.chapters.length > 0) {
      file.chapters.forEach((c, i) => songs.push({ f, s: c.start, e: file.chapters[i + 1]?.start ?? file.durationSeconds, t: c.title }))
    } else if (file.title) {
      songs.push({ f, s: 0, e: file.durationSeconds, t: file.title })
    }
  })
  return songs
}

export function buildIndex(db: Db, summaries: ConcertSummary[]): CatalogIndex {
  const files = stmt(db, "SELECT * FROM media_file ORDER BY concert_id, rel_path").all() as MediaFileRow[]
  const byConcert = new Map<string, MediaFileRow[]>()
  for (const f of files) {
    const list = byConcert.get(f.concert_id)
    if (list) list.push(f)
    else byConcert.set(f.concert_id, [f])
  }
  const plays = playCounts(db)
  const concerts = summaries.map((c): IndexConcert => {
    const rows = tvPlaylist(byConcert.get(c.id) ?? [])
    const playlist = rows.map((f) => toPlayableFile(f, rows.length > 1))
    return {
      id: c.id,
      artist: c.artist,
      title: c.title,
      date: c.date,
      venue: c.venue,
      city: c.city,
      poster: c.poster,
      playCount: plays.get(c.id)?.playCount ?? 0,
      lastPlayedAt: plays.get(c.id)?.lastPlayedAt ?? null,
      songs: indexSongs(playlist),
    }
  })
  const version = createHash("sha256").update(JSON.stringify(concerts)).digest("hex").slice(0, 16)
  return { version, concerts }
}
