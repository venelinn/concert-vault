// Playlists as the TV API and the NAS snapshot carry them (spec 011, contracts/tv-api.md "Playlists").

import type { Db } from "../db/connection.ts"
import { allPlaylistRecords, type PlaylistRecord } from "../db/playlists.ts"

export type TvPlaylist = PlaylistRecord & {
  /** Read-only on the TV (smart playlists, spec 012); always false for now. */
  auto: boolean
}

/** Every playlist for a TV, most recently changed first (deleted ones included when asked, for the NAS copy). */
export function tvPlaylists(db: Db, withDeleted = false): TvPlaylist[] {
  return allPlaylistRecords(db)
    .filter((p) => withDeleted || !p.deletedAt)
    .map((p) => ({ ...p, auto: false }))
}
