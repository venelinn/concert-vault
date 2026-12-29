// Loads catalog data for the TV API and maps it through present.ts (contracts/tv-api.md).

import { artistArtFor, backdropsFor, postersFor, resolveConcertArt } from "../artwork/repo.ts"
import { flagReasons } from "../db/chapter-review.ts"
import { getConcert, listMediaFiles } from "../db/concerts.ts"
import { listExtras } from "../db/extras.ts"
import type { Db } from "../db/connection.ts"
import { catalogItemsByIds } from "../db/queries.ts"
import { getSource, isOnline } from "../db/sources.ts"
import { listIdSet } from "../db/watchlist.ts"
import { progressMap, resumeFor } from "../db/progress.ts"
import { placeResume, tvPlaylist } from "./playlist.ts"
import { membersFor } from "../members/store.ts"
import { concertMembers } from "../members/view.ts"
import { toDetail, toSummary, type ConcertDetail, type ConcertSummary, type ViewingData } from "./present.ts"

/** The owner's viewing data for marking concerts: My list and playback progress. */
export function viewingData(db: Db): ViewingData {
  return { inMyList: listIdSet(db), progress: progressMap(db) }
}

export function loadSummaries(db: Db, ids: string[], viewing?: ViewingData): ConcertSummary[] {
  const items = catalogItemsByIds(db, ids)
  const concertIds = items.map((i) => i.id)
  const posters = postersFor(db, concertIds)
  const backdrops = backdropsFor(db, concertIds)
  const bands = artistArtFor(db, [...new Set(items.map((i) => i.artistKey).filter((k): k is string => k !== null))])
  return items.map((i) =>
    toSummary(i, { poster: posters.get(i.id), backdrop: backdrops.get(i.id), logo: i.artistKey ? bands.get(i.artistKey)?.logo : null }, viewing),
  )
}

export async function loadDetail(db: Db, id: string, viewing?: ViewingData): Promise<ConcertDetail | null> {
  const concert = getConcert(db, id)
  const [item] = catalogItemsByIds(db, [id])
  if (!concert || !item) return null
  const source = getSource(db, concert.source_id)
  const available = concert.status === "present" && !!source && (await isOnline(source.path))
  const art = resolveConcertArt(db, concert)
  const playlist = tvPlaylist(listMediaFiles(db, id))
  const flags = flagReasons(db, id)
  return toDetail({
    item,
    plot: concert.plot,
    available,
    poster: art.poster,
    backdrop: art.backdrop,
    logo: concert.artist_key ? artistArtFor(db, [concert.artist_key]).get(concert.artist_key)?.logo : null,
    playlist,
    // Only a file the TV will actually play can be resumed.
    resume: placeResume(resumeFor(db, id), playlist.map((f) => ({ id: f.id, durationSeconds: f.duration_seconds }))),
    flags,
    chaptersFlagged: flags.includes("chapters"),
    extras: listExtras(db, id),
    // Members on the concert's date (spec 017), like the web page.
    members: concertMembers(membersFor(db, concert.artist_key), item.date),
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
