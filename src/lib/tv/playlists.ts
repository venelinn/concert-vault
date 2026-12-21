// Playlists as the TV API and the NAS snapshot carry them (spec 011, contracts/tv-api.md "Playlists").

import type { Db } from "../db/connection.ts"
import { allPlaylistRecords, type PlaylistRecord } from "../db/playlists.ts"
import { MOST_PLAYED_ID, mostPlayedSongs } from "../playlists/most-played.ts"

export type TvPlaylist = PlaylistRecord & {
  /** Built by the Mac (Most played songs): shown first, not editable. The TV names it itself. */
  auto: boolean
}

/** The automatic playlist, when there's any history. */
export function autoPlaylists(db: Db): TvPlaylist[] {
  const items = mostPlayedSongs(db)
  if (items.length === 0) return []
  const updatedAt = items.reduce((max, i) => (i.addedAt > max ? i.addedAt : max), "")
  return [{ id: MOST_PLAYED_ID, name: "", description: null, updatedAt, deletedAt: null, createdAt: null, items, auto: true }]
}

/** Every playlist for a TV: the automatic one, then the owner's (deleted ones included when asked, for the NAS copy). */
export function tvPlaylists(db: Db, withDeleted = false): TvPlaylist[] {
  const own = allPlaylistRecords(db).filter((p) => withDeleted || !p.deletedAt)
  return [...autoPlaylists(db), ...own.map((p) => ({ ...p, auto: false }))]
}
