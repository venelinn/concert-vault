// Loads catalog data for the TV API and maps it through present.ts (contracts/tv-api.md).

import { postersFor, resolveConcertArt } from "../artwork/repo.ts"
import { getConcert, listMediaFiles } from "../db/concerts.ts"
import type { Db } from "../db/connection.ts"
import { catalogItemsByIds } from "../db/queries.ts"
import { getSource, isOnline } from "../db/sources.ts"
import { listIdSet } from "../db/watchlist.ts"
import { tvPlaylist } from "./playlist.ts"
import { toDetail, toSummary, type ConcertDetail, type ConcertSummary, type ViewingData } from "./present.ts"

/** The owner's viewing data for marking concerts (My list now; progress with US5). */
export function viewingData(db: Db): ViewingData {
  return { inMyList: listIdSet(db) }
}

export function loadSummaries(db: Db, ids: string[], viewing?: ViewingData): ConcertSummary[] {
  const items = catalogItemsByIds(db, ids)
  const posters = postersFor(db, items.map((i) => i.id))
  return items.map((i) => toSummary(i, posters.get(i.id), viewing))
}

export async function loadDetail(db: Db, id: string, viewing?: ViewingData): Promise<ConcertDetail | null> {
  const concert = getConcert(db, id)
  const [item] = catalogItemsByIds(db, [id])
  if (!concert || !item) return null
  const source = getSource(db, concert.source_id)
  const available = concert.status === "present" && !!source && (await isOnline(source.path))
  const art = resolveConcertArt(db, concert)
  return toDetail({
    item,
    plot: concert.plot,
    available,
    poster: art.poster,
    backdrop: art.backdrop,
    playlist: tvPlaylist(listMediaFiles(db, id)),
    viewing,
  })
}

/**
 * Phase 0 playback test (research T15): one concert for each container × video codec × audio codec
 * combination in the library, preferring present concerts.
 */
export function sampleConcertIds(db: Db): string[] {
  const rows = db
    .prepare(
      `SELECT c.id AS id,
              upper(m.format) || ' · ' || coalesce(m.video_codec, '-') || ' · ' || coalesce(m.audio_codec, '-') AS combo
       FROM media_file m JOIN concert c ON c.id = m.concert_id
       ORDER BY (c.status = 'present') DESC, c.sort_date DESC, c.id`,
    )
    .all() as { id: string; combo: string }[]
  const seen = new Set<string>()
  const ids: string[] = []
  for (const r of rows) {
    if (seen.has(r.combo)) continue
    seen.add(r.combo)
    if (!ids.includes(r.id)) ids.push(r.id)
  }
  return ids
}
