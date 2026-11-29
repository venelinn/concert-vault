// Owner-triggered online fetch (FR-035, FR-050, FR-053): official concert covers and band
// information. One job at a time; progress is polled. Only artist/title/year are sent.

import { randomUUID } from "node:crypto"
import { removeCached, processImage } from "../artwork/process.ts"
import { repairArtworkCache } from "../artwork/repair.ts"
import { findConcertArtwork, upsertArtistArtwork, upsertConcertArtwork } from "../artwork/repo.ts"
import { effective, recomputeDerived, type ConcertRow } from "../db/concerts.ts"
import { nowIso, type Db } from "../db/connection.ts"
import { getSettings } from "../db/settings.ts"
import { stmt } from "../db/statements.ts"
import { yearOf } from "../parse/date.ts"
import { bandFind, bandFindByMbid, coverArtFind, getImage, tmdbFind, type BandInfo, type CoverCandidate, type CoverResult } from "./providers.ts"

export type OnlineJob = {
  state: "idle" | "running" | "done" | "failed"
  total: number
  done: number
  current: string | null
  covers: number
  bands: number
  notFound: number
  error: string | null
}

const g = globalThis as unknown as { __cvOnlineJob?: OnlineJob }

export function onlineJobStatus(): OnlineJob {
  return g.__cvOnlineJob ?? { state: "idle", total: 0, done: 0, current: null, covers: 0, bands: 0, notFound: 0, error: null }
}

async function saveConcertImage(db: Db, concertId: string, role: "poster" | "backdrop", url: string): Promise<boolean> {
  const bytes = await getImage(url)
  if (!bytes) return false
  const existing = findConcertArtwork(db, concertId, "online", url, role)
  const id = existing?.id ?? randomUUID()
  try {
    upsertConcertArtwork(db, { concertId, origin: "online", role, sourceRef: url, sourceSize: bytes.byteLength, sourceMtime: null, rank: 0, id }, await processImage(bytes, role, id))
    // Older online images of the same role are replaced.
    const stale = stmt(db, "SELECT id, cache_key FROM artwork WHERE concert_id = ? AND origin = 'online' AND role = ? AND id <> ?").all(concertId, role, id) as { id: string; cache_key: string }[]
    for (const s of stale) {
      stmt(db, "DELETE FROM artwork WHERE id = ?").run(s.id)
      await removeCached(s.cache_key)
    }
    return true
  } catch {
    return false
  }
}

async function saveArtistImage(db: Db, artistKey: string, role: "poster" | "backdrop" | "logo", url: string | null): Promise<void> {
  if (!url) return
  const bytes = await getImage(url)
  if (!bytes) return
  const existing = stmt(db, "SELECT id FROM artwork WHERE artist_key = ? AND origin = 'online' AND role = ?").get(artistKey, role) as { id: string } | undefined
  const id = existing?.id ?? randomUUID()
  try {
    upsertArtistArtwork(db, { artistKey, origin: "online", role, sourceRef: url, id }, await processImage(bytes, role, id))
  } catch {
    // unusable image: skip
  }
}

/** Finds and stores one concert's official cover (TMDb first, then Cover Art Archive). */
export async function fetchConcertCover(db: Db, concert: ConcertRow, tmdbKey: string | null): Promise<CoverResult | null> {
  const e = effective(concert)
  const query = { artist: e.artist, title: concert.title ?? e.venue, year: yearOf(e.date) }
  if (!query.title && !query.artist) return null
  const found = (tmdbKey ? await tmdbFind(tmdbKey, query) : null) ?? (await coverArtFind(query))
  if (!found) {
    // A previous (unpinned) match that no longer passes the matching rules is cleared.
    if (!concert.match_pinned) {
      const old = stmt(db, "SELECT id, cache_key FROM artwork WHERE concert_id = ? AND origin = 'online'").all(concert.id) as { id: string; cache_key: string }[]
      for (const o of old) {
        stmt(db, "DELETE FROM artwork WHERE id = ?").run(o.id)
        await removeCached(o.cache_key)
      }
      if (old.length > 0) stmt(db, "UPDATE concert SET match_provider = NULL, match_id = NULL, title = NULL, plot = NULL WHERE id = ? AND match_provider IN ('tmdb', 'musicbrainz')").run(concert.id)
    }
    return null
  }
  if (found.posterUrl) await saveConcertImage(db, concert.id, "poster", found.posterUrl)
  if (found.backdropUrl) await saveConcertImage(db, concert.id, "backdrop", found.backdropUrl)
  stmt(
    db,
    `UPDATE concert SET match_provider = ?, match_id = ?, title = COALESCE(title, ?), plot = COALESCE(plot, ?) WHERE id = ?`,
  ).run(found.provider, found.id, found.title, found.plot, concert.id)
  recomputeDerived(db, concert.id)
  return found
}

/** Applies a chosen "Identify concert" candidate: downloads its images and pins the match. */
export async function applyConcertMatch(db: Db, concertId: string, c: CoverCandidate): Promise<boolean> {
  let saved = false
  if (c.posterUrl) saved = (await saveConcertImage(db, concertId, "poster", c.posterUrl)) || saved
  if (c.backdropUrl) saved = (await saveConcertImage(db, concertId, "backdrop", c.backdropUrl)) || saved
  stmt(db, "UPDATE concert SET match_provider = ?, match_id = ?, match_pinned = 1, title = ?, plot = COALESCE(?, plot) WHERE id = ?").run(
    c.provider, c.id, c.title, c.overview, concertId,
  )
  recomputeDerived(db, concertId)
  return saved
}

/** "None of these": removes the concert's online cover and pins "no match". */
export async function clearConcertMatch(db: Db, concertId: string): Promise<void> {
  const old = stmt(db, "SELECT id, cache_key FROM artwork WHERE concert_id = ? AND origin = 'online'").all(concertId) as { id: string; cache_key: string }[]
  for (const o of old) {
    stmt(db, "DELETE FROM artwork WHERE id = ?").run(o.id)
    await removeCached(o.cache_key)
  }
  stmt(db, "UPDATE concert SET match_provider = NULL, match_id = NULL, match_pinned = 1 WHERE id = ?").run(concertId)
}

/** Finds and stores one artist's information and images (TheAudioDB, Wikipedia fallback). */
export async function fetchBand(db: Db, artistKey: string, displayName: string, identified?: { mbid: string }): Promise<boolean> {
  const info: BandInfo | null = identified ? await bandFindByMbid(identified.mbid, displayName) : await bandFind(displayName)
  if (identified) {
    // Replace any previous (possibly wrong) online band images.
    const old = stmt(db, "SELECT id, cache_key FROM artwork WHERE artist_key = ? AND origin = 'online'").all(artistKey) as { id: string; cache_key: string }[]
    for (const o of old) {
      stmt(db, "DELETE FROM artwork WHERE id = ?").run(o.id)
      await removeCached(o.cache_key)
    }
  }
  const now = nowIso()
  stmt(
    db,
    `INSERT INTO artist_lookup (artist_key, id, display_name, state, provider_artist_id, musicbrainz_id, pinned, query, looked_up_at,
       biography, genre, origin_place, formed_year, website, bio_source)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (artist_key) DO UPDATE SET state = excluded.state, provider_artist_id = excluded.provider_artist_id,
       musicbrainz_id = excluded.musicbrainz_id, looked_up_at = excluded.looked_up_at, biography = excluded.biography,
       genre = excluded.genre, origin_place = excluded.origin_place, formed_year = excluded.formed_year,
       website = excluded.website, bio_source = excluded.bio_source`,
  ).run(
    artistKey, randomUUID(), displayName, info ? "matched" : "no_match", info?.providerId ?? null, info?.musicbrainzId ?? null,
    displayName, now, info?.biography ?? null, info?.genre ?? null, info?.origin ?? null, info?.formedYear ?? null,
    info?.website ?? null, info?.bioSource ?? null,
  )
  if (identified) stmt(db, "UPDATE artist_lookup SET pinned = 1, musicbrainz_id = ? WHERE artist_key = ?").run(identified.mbid, artistKey)
  if (!info) return false
  await saveArtistImage(db, artistKey, "poster", info.thumbUrl)
  await saveArtistImage(db, artistKey, "backdrop", info.fanartUrl)
  await saveArtistImage(db, artistKey, "logo", info.logoUrl)
  return true
}

/**
 * Fetches covers for concerts that have no official cover yet and band info for artists not looked
 * up yet (or everything for one concert when `concertId` is given). Returns immediately.
 */
export function startOnlineFetch(db: Db, options: { concertId?: string; force?: boolean } = {}): { ok: true } | { ok: false; error: string } {
  const settings = getSettings(db)
  if (!settings.online_artwork) return { ok: false, error: "onlineOff" }
  if (g.__cvOnlineJob?.state === "running") return { ok: false, error: "onlineRunning" }
  // Drop rows whose image file is missing (and orphan files) so this fetch re-downloads them.
  void repairArtworkCache(db)

  const concerts = (
    options.concertId
      ? stmt(db, "SELECT * FROM concert WHERE id = ?").all(options.concertId)
      : stmt(
          db,
          `SELECT * FROM concert c WHERE (match_pinned = 0 AND NOT EXISTS
             (SELECT 1 FROM artwork a WHERE a.concert_id = c.id AND a.origin IN ('online', 'manual', 'folder') AND a.role = 'poster'))
           -- covers fetched before originals were used (TMDb w780/w1280) are fetched again in full quality
           OR EXISTS (SELECT 1 FROM artwork a WHERE a.concert_id = c.id AND a.origin = 'online' AND a.source_ref LIKE 'https://image.tmdb.org/t/p/w%')`,
        ).all()
  ) as ConcertRow[]
  const artists = (
    options.concertId
      ? stmt(db, "SELECT artist_key, COALESCE(artist_override, scanned_artist) AS name FROM concert WHERE id = ? AND artist_key IS NOT NULL").all(options.concertId)
      : stmt(
          db,
          `SELECT c.artist_key, MIN(COALESCE(c.artist_override, c.scanned_artist)) AS name FROM concert c
           WHERE c.artist_key IS NOT NULL AND NOT EXISTS (SELECT 1 FROM artist_lookup l WHERE l.artist_key = c.artist_key AND (l.pinned = 1 OR l.looked_up_at IS NOT NULL))
           GROUP BY c.artist_key`,
        ).all()
  ) as { artist_key: string; name: string }[]

  const job: OnlineJob = { state: "running", total: concerts.length + artists.length, done: 0, current: null, covers: 0, bands: 0, notFound: 0, error: null }
  g.__cvOnlineJob = job
  const tmdbKey = settings.tmdb_api_key || null

  void (async () => {
    try {
      for (const a of artists) {
        job.current = a.name
        if (await fetchBand(db, a.artist_key, a.name)) job.bands++
        job.done++
      }
      for (const c of concerts) {
        const e = effective(c)
        job.current = [e.artist, c.title ?? e.venue].filter(Boolean).join(" — ")
        if (await fetchConcertCover(db, c, tmdbKey)) job.covers++
        else job.notFound++
        job.done++
      }
      job.state = "done"
    } catch (error) {
      job.state = "failed"
      job.error = error instanceof Error ? error.message : String(error)
    } finally {
      job.current = null
    }
  })()
  return { ok: true }
}
