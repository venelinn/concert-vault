// What the web's Playlists pages show (spec 011): cards with a cover, and a playlist's entries with
// the concert they come from. Songs are looked up again in the concert's current chapters (FR-002).

import { postersFor, type ArtworkView } from "../artwork/repo.ts"
import type { Db } from "../db/connection.ts"
import { getPlaylist, listPlaylists, type PlaylistItem } from "../db/playlists.ts"
import { stmt } from "../db/statements.ts"
import { MOST_PLAYED_ID, mostPlayedSongs } from "./most-played.ts"
import { isSongItem } from "./item-key.ts"
import { concertSongs, findSong } from "./songs.ts"

export type PlaylistCardView = {
  id: string
  name: string | null
  description: string | null
  auto: boolean
  count: number
  seconds: number
  covers: ArtworkView[]
  /** Concerts behind the cover, for a generated tile when there's no artwork. */
  coverArtist: string | null
}

export type PlaylistEntryView = {
  item: PlaylistItem
  concert: { id: string; artist: string | null; title: string | null; date: string | null; venue: string | null; artistKey: string | null }
  poster: ArtworkView | null
  /** The song's current title and length (or the concert's length); null title for a whole concert. */
  songTitle: string | null
  seconds: number | null
  /** A song no longer in the concert's chapters: greyed, skipped when playing. */
  missing: boolean
}

export type PlaylistView = {
  id: string
  name: string | null
  description: string | null
  auto: boolean
  updatedAt: string | null
  entries: PlaylistEntryView[]
  seconds: number
  covers: ArtworkView[]
}

type ConcertRow = PlaylistEntryView["concert"] & { duration_seconds: number | null }

function concertRow(db: Db, id: string): ConcertRow | undefined {
  return stmt(
    db,
    `SELECT id, COALESCE(artist_override, scanned_artist) AS artist, title, COALESCE(date_override, scanned_date) AS date,
            NULLIF(COALESCE(venue_override, scanned_venue), '') AS venue, artist_key AS artistKey, duration_seconds
     FROM concert WHERE id = ?`,
  ).get(id) as ConcertRow | undefined
}

function coversOf(db: Db, ids: string[]): ArtworkView[] {
  const posters = postersFor(db, ids)
  return ids.map((id) => posters.get(id)).filter((p): p is ArtworkView => Boolean(p)).slice(0, 4)
}

function distinct(items: PlaylistItem[]): string[] {
  return [...new Set(items.map((i) => i.concertId))]
}

/** Most played songs first (when there's history), then the owner's playlists. */
export function playlistCards(db: Db): PlaylistCardView[] {
  const cards: PlaylistCardView[] = []
  const auto = mostPlayedSongs(db)
  if (auto.length > 0) {
    const ids = distinct(auto)
    cards.push({
      id: MOST_PLAYED_ID,
      name: null,
      description: null,
      auto: true,
      count: auto.length,
      seconds: auto.reduce((n, i) => n + (i.seconds ?? 0), 0),
      covers: coversOf(db, ids.slice(0, 4)),
      coverArtist: concertRow(db, ids[0])?.artist ?? null,
    })
  }
  for (const p of listPlaylists(db)) {
    cards.push({
      id: p.id,
      name: p.name,
      description: p.description,
      auto: false,
      count: p.count,
      seconds: p.seconds,
      covers: coversOf(db, p.coverIds),
      coverArtist: p.coverIds[0] ? (concertRow(db, p.coverIds[0])?.artist ?? null) : null,
    })
  }
  return cards
}

export function playlistView(db: Db, id: string): PlaylistView | null {
  const auto = id === MOST_PLAYED_ID
  const playlist = auto ? null : getPlaylist(db, id)
  if (!auto && !playlist) return null
  const items = auto ? mostPlayedSongs(db) : playlist!.items
  const ids = distinct(items)
  const posters = postersFor(db, ids)
  const files = stmt(db, "SELECT id, rel_path, bytes, duration_seconds, chapters FROM media_file WHERE concert_id = ?")
  const songsCache = new Map<string, ReturnType<typeof concertSongs>>()
  const entries: PlaylistEntryView[] = []
  for (const item of items) {
    const concert = concertRow(db, item.concertId)
    if (!concert) continue
    const { duration_seconds: length, ...info } = concert
    if (!isSongItem(item)) {
      entries.push({ item, concert: info, poster: posters.get(item.concertId) ?? null, songTitle: null, seconds: length, missing: false })
      continue
    }
    let songs = songsCache.get(item.concertId)
    if (!songs) {
      songs = concertSongs(files.all(item.concertId) as Parameters<typeof concertSongs>[0])
      songsCache.set(item.concertId, songs)
    }
    const song = findSong(songs, item)
    entries.push({
      item,
      concert: info,
      poster: posters.get(item.concertId) ?? null,
      songTitle: song?.title ?? item.title,
      seconds: song?.seconds ?? item.seconds,
      missing: !song,
    })
  }
  return {
    id,
    name: playlist?.name ?? null,
    description: playlist?.description ?? null,
    auto,
    updatedAt: playlist?.updatedAt ?? null,
    entries,
    seconds: entries.reduce((n, e) => n + (e.missing ? 0 : (e.seconds ?? 0)), 0),
    covers: coversOf(db, ids.slice(0, 4)),
  }
}
