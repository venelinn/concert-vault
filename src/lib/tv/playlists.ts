// Playlists as the TV API and the NAS snapshot carry them (spec 011, contracts/tv-api.md "Playlists"),
// followed by the collections the owner chose to show (spec 012 FR-005) and the TV shows (spec 013).

import { collectionOrders, shownCollections, songLists } from "../collections/repo.ts"
import type { Category } from "../collections/definitions.ts"
import type { Db } from "../db/connection.ts"
import { allPlaylistRecords, type PlaylistRecord } from "../db/playlists.ts"
import { pickedShowArt } from "../shows/art.ts"
import { showView } from "../shows/view.ts"
import { artUrl } from "./present.ts"
import { listShows } from "../shows/repo.ts"
import { homeLists } from "../playlists/view.ts"

export type TvEpisodeItem = { season?: number; episode?: number; episodeName?: string | null; episodePlot?: string | null }

export type TvPlaylist = Omit<PlaylistRecord, "items"> & {
  items: (PlaylistRecord["items"][number] & TvEpisodeItem)[]
  /** Read-only on the TV: a collection built from data (spec 012) or a TV show (spec 013). */
  auto: boolean
  /** Set for collections: what they're built from; "song" / "guest" for song lists (the owner may delete those); "show" for a TV show. */
  category?: Category | "song" | "guest" | "show" | "home"
  /** A show's own cover and backdrop (Show images), when the owner picked them. */
  cover?: string | null
  backdrop?: string | null
}

/** A TV show's id on the TV ("show-<uuid>"): never mistaken for a playlist's. */
export const SHOW_PREFIX = "show-"

/** TV shows (spec 013) as read-only playlists of their episodes in order, each with its season, number and name. */
export function tvShows(db: Db): TvPlaylist[] {
  return listShows(db).flatMap((s) => {
    const view = showView(db, s.id)
    if (!view || view.episodes.length === 0) return []
    const art = pickedShowArt(db, s.id)
    return [{
      id: SHOW_PREFIX + s.id,
      name: s.name,
      description: view.plot,
      updatedAt: COLLECTION_STAMP,
      createdAt: COLLECTION_STAMP,
      deletedAt: null,
      items: view.episodes.map((e) => ({ concertId: e.concertId, season: e.season, episode: e.episode, episodeName: e.name, episodePlot: e.plot })),
      auto: true,
      category: "show" as const,
      cover: artUrl(art.poster, "sm"),
      backdrop: artUrl(art.backdrop, "lg"),
    }]
  })
}

/** Collections never change on a TV; a fixed time keeps the NAS copy the same between publishes. */
const COLLECTION_STAMP = "2000-01-01T00:00:00.000Z"

/**
 * Spec 018: a read-only playlist per Home videos folder, named after its source (category "home"), then
 * "Home videos" for those typed by hand elsewhere. TV 0.17 shows them beside My list, older TVs among
 * the collections.
 */
export function tvHomeVideos(db: Db): TvPlaylist[] {
  return homeLists(db).map((l) => ({
    id: l.id,
    name: l.name ?? "Home videos",
    description: null,
    // Fixed, so the NAS copy stays the same between publishes while nothing changes.
    updatedAt: COLLECTION_STAMP,
    createdAt: COLLECTION_STAMP,
    deletedAt: null,
    items: l.ids.map((concertId) => ({ concertId })),
    auto: true,
    category: "home" as const,
  }))
}

/** Song lists, then collections, as read-only playlists (songs, or whole concerts), oldest show first. */
export function tvCollections(db: Db): TvPlaylist[] {
  const lists: TvPlaylist[] = songLists(db).map((l) => ({
    id: l.id,
    name: l.name,
    description: null,
    updatedAt: l.updatedAt,
    createdAt: l.createdAt ?? l.updatedAt,
    deletedAt: null,
    items: l.items.map((i) => ({ concertId: i.concertId, fileId: i.fileId, songKey: i.songKey, title: i.title, start: i.start, seconds: i.seconds })),
    auto: true,
    category: l.kind,
  }))
  // A collection the owner put in order changes when they move something (FR-008); otherwise never.
  const orders = collectionOrders(db)
  return [...lists, ...shownCollections(db).map((c) => ({
    id: c.id,
    name: c.name,
    description: null,
    updatedAt: orders.get(c.id)?.updatedAt ?? COLLECTION_STAMP,
    createdAt: COLLECTION_STAMP,
    deletedAt: null,
    items: c.concertIds.map((concertId) => ({ concertId })),
    auto: true,
    category: c.category,
  }))]
}

/** Every playlist for a TV, most recently changed first (deleted ones included when asked, for the NAS copy), then the collections. */
export function tvPlaylists(db: Db, withDeleted = false): TvPlaylist[] {
  const own = allPlaylistRecords(db)
    .filter((p) => withDeleted || !p.deletedAt)
    .map((p) => ({ ...p, auto: false }))
  return [...own, ...tvHomeVideos(db), ...tvCollections(db), ...tvShows(db)]
}
