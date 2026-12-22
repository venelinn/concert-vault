// What the web's Playlists pages show (spec 011): cards with a cover, and a playlist's entries with
// the concert they come from. Songs are looked up again in the concert's current chapters (FR-002).

import { backdropsFor, postersFor, type ArtworkView } from "../artwork/repo.ts"
import { allCollections, shownCollections, songLists } from "../collections/repo.ts"
import type { Category } from "../collections/definitions.ts"
import type { Db } from "../db/connection.ts"
import { getPlaylist, listPlaylists, type PlaylistItem } from "../db/playlists.ts"
import { stmt } from "../db/statements.ts"
import { listIds } from "../db/watchlist.ts"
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
  /** Set for collections (spec 012); "song" / "guest" for song lists. */
  category?: Category | "song" | "guest"
  /** Where the card goes when it isn't a playlist page (My list, a TV show). */
  href?: string
  /** The line under the name in place of "8 items · 2h" ("8 episodes · 6h"). */
  meta?: string
}

export type PlaylistEntryView = {
  item: PlaylistItem
  concert: { id: string; artist: string | null; title: string | null; date: string | null; venue: string | null; artistKey: string | null }
  poster: ArtworkView | null
  /** The concert's wide picture, for a bigger row (as on the TV). */
  backdrop: ArtworkView | null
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
  /** Set for collections (spec 012); "song" / "guest" for song lists. */
  category?: Category | "song" | "guest"
  /** How rows move: an own playlist (move and remove), a collection (move only, FR-008), or not at all. */
  reorder: "playlist" | "collection" | null
  /** A collection in the owner's order rather than oldest first. */
  ordered?: boolean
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

/** The owner's playlists, most recently changed first. */
export function playlistCards(db: Db): PlaylistCardView[] {
  const cards: PlaylistCardView[] = []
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

/** My list as the first card on the Playlists page (spec 013: it left the top bar). */
export function myListCard(db: Db, name: string): PlaylistCardView {
  const ids = listIds(db)
  const seconds = ids.reduce((n, id) => n + (concertRow(db, id)?.duration_seconds ?? 0), 0)
  return { id: "my-list", name, description: null, auto: true, count: ids.length, seconds, covers: coversOf(db, ids.slice(0, 4)), coverArtist: null, href: "/catalog?list=1" }
}

/** The owner's song lists, then the collections they chose to show (spec 012), as cards. */
export function collectionCards(db: Db): PlaylistCardView[] {
  const lists = songLists(db).map((l): PlaylistCardView => {
    const ids = [...new Set(l.items.map((i) => i.concertId))]
    return { id: l.id, name: l.name, description: null, auto: true, count: l.items.length, seconds: l.items.reduce((n, i) => n + (i.seconds ?? 0), 0), covers: coversOf(db, ids.slice(0, 4)), coverArtist: null, category: l.kind }
  })
  return [...lists, ...shownCollections(db).map((c) => {
    const seconds = c.concertIds.reduce((n, id) => n + (concertRow(db, id)?.duration_seconds ?? 0), 0)
    return { id: c.id, name: c.name, description: null, auto: true, count: c.concertIds.length, seconds, covers: coversOf(db, c.concertIds.slice(0, 4)), coverArtist: null, category: c.category }
  })]
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function playlistView(db: Db, id: string): PlaylistView | null {
  if (!UUID.test(id)) {
    const epoch = new Date(0).toISOString()
    // A song list (spec 012 phase 2): songs, oldest show first; the owner may delete it.
    const list = songLists(db).find((x) => x.id === id)
    if (list) {
      const items = list.items.map((i) => ({ ...i, addedAt: epoch }))
      return { ...entriesView(db, items), id, name: list.name, description: null, auto: true, updatedAt: list.updatedAt, category: list.kind, reorder: null }
    }
    // A collection (spec 012): whole concerts, oldest first or in the owner's order (FR-008). Hidden ones still open by link.
    const c = allCollections(db).find((x) => x.id === id)
    if (!c) return null
    return { ...entriesView(db, c.concertIds.map((concertId) => ({ concertId, fileId: null, songKey: null, title: null, start: null, seconds: null, addedAt: epoch }))), id, name: c.name, description: null, auto: true, updatedAt: null, category: c.category, reorder: "collection", ordered: c.ordered }
  }
  const playlist = getPlaylist(db, id)
  if (!playlist) return null
  return { ...entriesView(db, playlist.items), id, name: playlist.name, description: playlist.description, auto: false, updatedAt: playlist.updatedAt, reorder: "playlist" }
}

function entriesView(db: Db, items: PlaylistItem[]): Pick<PlaylistView, "entries" | "seconds" | "covers"> {
  const ids = distinct(items)
  const posters = postersFor(db, ids)
  const backdrops = backdropsFor(db, ids)
  const files = stmt(db, "SELECT id, rel_path, bytes, duration_seconds, chapters FROM media_file WHERE concert_id = ?")
  const songsCache = new Map<string, ReturnType<typeof concertSongs>>()
  const entries: PlaylistEntryView[] = []
  for (const item of items) {
    const concert = concertRow(db, item.concertId)
    if (!concert) continue
    const { duration_seconds: length, ...info } = concert
    if (!isSongItem(item)) {
      entries.push({ item, concert: info, poster: posters.get(item.concertId) ?? null, backdrop: backdrops.get(item.concertId) ?? null, songTitle: null, seconds: length, missing: false })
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
      backdrop: backdrops.get(item.concertId) ?? null,
      songTitle: song?.title ?? item.title,
      seconds: song?.seconds ?? item.seconds,
      missing: !song,
    })
  }
  return {
    entries,
    seconds: entries.reduce((n, e) => n + (e.missing ? 0 : (e.seconds ?? 0)), 0),
    covers: coversOf(db, ids.slice(0, 4)),
  }
}
