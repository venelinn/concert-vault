// Owner-triggered online fetch (FR-035, FR-050, FR-053): official concert covers and band
// information. One job at a time; progress is polled. Only artist/title/year are sent.

import { randomUUID } from "node:crypto"
import { fitFor, hasOriginal, processImage, readArtworkSource, removeCached, type Processed } from "../artwork/process.ts"
import { measureBackdropsInUse } from "../artwork/backdrop-check.ts"
import { repairArtworkCache } from "../artwork/repair.ts"
import { findConcertArtwork, replaceArtistOnlineSet, upsertConcertArtwork } from "../artwork/repo.ts"
import { effective, recomputeDerived, type ConcertRow } from "../db/concerts.ts"
import { nowIso, type Db } from "../db/connection.ts"
import { getSettings } from "../db/settings.ts"
import { stmt } from "../db/statements.ts"
import { yearOf } from "../parse/date.ts"
import { VARIOUS_KEY } from "../various.ts"
import { fetchMembers, retryMissingPhotos } from "../members/fetch.ts"
import { bandsMissingPhotos } from "../members/store.ts"
import { bandFind, bandFindByMbid, coverArtFind, fanartArtist, getImage, tmdbFind, type BandInfo, type CoverCandidate, type CoverResult, type FanartImages } from "./providers.ts"

export type OnlineJob = {
  state: "idle" | "running" | "done" | "failed"
  total: number
  done: number
  current: string | null
  covers: number
  bands: number
  /** Band images added from fanart.tv, plus images re-fitted to their shape. */
  images: number
  notFound: number
  error: string | null
}

const g = globalThis as unknown as { __cvOnlineJob?: OnlineJob }

export function onlineJobStatus(): OnlineJob {
  return g.__cvOnlineJob ?? { state: "idle", total: 0, done: 0, current: null, covers: 0, bands: 0, images: 0, notFound: 0, error: null }
}

/**
 * Downloads one online image for a concert. `replace` (the automatic fetch) removes the concert's other
 * online images of that role; picking one yourself in "Fix details & artwork" keeps them, so you can
 * switch back. Returns the artwork id, or null when the image couldn't be used.
 */
export async function saveConcertImage(db: Db, concertId: string, role: "poster" | "backdrop", url: string, replace = true): Promise<string | null> {
  const bytes = await getImage(url)
  if (!bytes) return null
  const existing = findConcertArtwork(db, concertId, "online", url, role)
  const id = existing?.id ?? randomUUID()
  try {
    upsertConcertArtwork(db, { concertId, origin: "online", role, sourceRef: url, sourceSize: bytes.byteLength, sourceMtime: null, rank: 0, id }, await processImage(bytes, role, id))
    // Older online images of the same role are replaced.
    const stale = replace ? (stmt(db, "SELECT id, cache_key FROM artwork WHERE concert_id = ? AND origin = 'online' AND role = ? AND id <> ?").all(concertId, role, id) as { id: string; cache_key: string }[]) : []
    for (const s of stale) {
      stmt(db, "DELETE FROM artwork WHERE id = ?").run(s.id)
      await removeCached(s.cache_key)
    }
    return id
  } catch {
    return null
  }
}

/** How many online images a band keeps per use (fanart.tv often has dozens). */
const MAX_BAND_IMAGES = { poster: 3, backdrop: 4, logo: 1 } as const

/**
 * Sets a band's online images for one use to `urls` (best first, duplicates and failures skipped).
 * Images already stored keep their files; ones no longer listed are removed. Nothing is removed when
 * none of the new images could be downloaded. Returns how many images are stored.
 */
async function saveArtistImages(db: Db, artistKey: string, role: "poster" | "backdrop" | "logo", urls: (string | null | undefined)[]): Promise<number> {
  const wanted = [...new Set(urls.filter((u): u is string => Boolean(u)))].slice(0, MAX_BAND_IMAGES[role])
  if (wanted.length === 0) return 0
  const items: { sourceRef: string; id: string; processed: Processed }[] = []
  for (const url of wanted) {
    const existing = stmt(db, "SELECT id FROM artwork WHERE artist_key = ? AND origin = 'online' AND role = ? AND source_ref = ?").get(artistKey, role, url) as { id: string } | undefined
    const bytes = await getImage(url)
    if (!bytes) continue
    const id = existing?.id ?? randomUUID()
    try {
      items.push({ sourceRef: url, id, processed: await processImage(bytes, role, id) })
    } catch {
      // unusable image: skip
    }
  }
  if (items.length === 0) return 0
  for (const stale of replaceArtistOnlineSet(db, artistKey, role, items)) await removeCached(stale.cache_key)
  return items.length
}

/** The band's current online image addresses for one use (to keep them alongside new ones). */
function onlineRefs(db: Db, artistKey: string, role: string): string[] {
  return (stmt(db, "SELECT source_ref FROM artwork WHERE artist_key = ? AND origin = 'online' AND role = ? ORDER BY rank").all(artistKey, role) as { source_ref: string }[]).map((r) => r.source_ref)
}

/**
 * Adds fanart.tv images for an identified band: HD backgrounds first for backdrops, its photos after
 * the existing ones, and its HD logo. Marks the band as checked even when fanart.tv has nothing, so it
 * isn't asked again every fetch. Returns how many images were stored, or null when the lookup failed.
 */
export async function fetchFanart(db: Db, artistKey: string, mbid: string, apiKey: string, base?: FanartImages | null): Promise<number | null> {
  const fanart = base ?? (await fanartArtist(apiKey, mbid))
  if (!fanart) return null
  let stored = 0
  if (fanart.backgrounds.length) stored += await saveArtistImages(db, artistKey, "backdrop", [...fanart.backgrounds, ...onlineRefs(db, artistKey, "backdrop")])
  if (fanart.thumbs.length) stored += await saveArtistImages(db, artistKey, "poster", [...onlineRefs(db, artistKey, "poster"), ...fanart.thumbs])
  if (fanart.logo) stored += await saveArtistImages(db, artistKey, "logo", [fanart.logo])
  stmt(db, "UPDATE artist_lookup SET fanart_checked_at = ? WHERE artist_key = ?").run(nowIso(), artistKey)
  return stored
}

/**
 * Re-fits images stored before shapes were handled (fit IS NULL) whose shape is far from their slot,
 * e.g. square album covers cropped into 2:3 posters. Online images are downloaded again; your own
 * images are re-made from their kept original (older ones without an original are left as they are).
 */
export async function refitArtwork(db: Db, onProgress?: (label: string) => void): Promise<number> {
  const rows = stmt(db, "SELECT id, origin, role, source_ref, cache_key, width, height FROM artwork WHERE fit IS NULL AND origin IN ('online', 'manual') AND role IN ('poster', 'backdrop')").all() as {
    id: string
    origin: "online" | "manual"
    role: "poster" | "backdrop"
    source_ref: string
    cache_key: string
    width: number
    height: number
  }[]
  let refitted = 0
  for (const row of rows) {
    if (fitFor(row.role, row.width, row.height) === "crop") {
      stmt(db, "UPDATE artwork SET fit = 'crop' WHERE id = ?").run(row.id)
      continue
    }
    onProgress?.(row.source_ref)
    // Without its original, your image would be re-fitted from its own crop: leave it as it is.
    const bytes = row.origin === "online" ? await getImage(row.source_ref) : (await hasOriginal(row.cache_key)) ? await readArtworkSource(row.cache_key) : null
    if (!bytes) {
      stmt(db, "UPDATE artwork SET fit = 'crop' WHERE id = ?").run(row.id)
      continue
    }
    try {
      const p = await processImage(bytes, row.role, row.cache_key)
      stmt(db, "UPDATE artwork SET width = ?, height = ?, dominant_color = ?, placeholder = ?, fit = ? WHERE id = ?").run(p.width, p.height, p.dominantColor, p.placeholder, p.fit, row.id)
      refitted++
    } catch {
      stmt(db, "UPDATE artwork SET fit = 'crop' WHERE id = ?").run(row.id)
    }
  }
  return refitted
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

/**
 * Applies a chosen "Identify concert" candidate: downloads its images, pins the match and puts the
 * images in use. Picking a cover is an explicit choice, so it replaces an earlier choice (such as
 * your own upload, which stays available in Fix → Artwork).
 */
export async function applyConcertMatch(db: Db, concertId: string, c: CoverCandidate): Promise<boolean> {
  let saved = false
  const posterId = c.posterUrl ? await saveConcertImage(db, concertId, "poster", c.posterUrl) : null
  const backdropId = c.backdropUrl ? await saveConcertImage(db, concertId, "backdrop", c.backdropUrl) : null
  if (posterId) {
    stmt(db, "UPDATE concert SET poster_artwork_id = ? WHERE id = ?").run(posterId, concertId)
    saved = true
  }
  if (backdropId) {
    stmt(db, "UPDATE concert SET backdrop_artwork_id = ? WHERE id = ?").run(backdropId, concertId)
    saved = true
  }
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
export async function fetchBand(
  db: Db,
  artistKey: string,
  displayName: string,
  identified?: { mbid: string },
  fanartKey?: string | null,
  options: { refreshPhotos?: boolean } = {},
): Promise<boolean> {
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
  // fanart.tv (when you've added a key) has HD backgrounds and logos; TheAudioDB's images come after.
  const mbid = identified?.mbid ?? info.musicbrainzId
  const fanart = fanartKey && mbid ? await fanartArtist(fanartKey, mbid) : null
  await saveArtistImages(db, artistKey, "poster", [info.thumbUrl, ...(fanart?.thumbs ?? [])])
  await saveArtistImages(db, artistKey, "backdrop", [...(fanart?.backgrounds ?? []), info.fanartUrl])
  await saveArtistImages(db, artistKey, "logo", [fanart?.logo ?? info.logoUrl])
  if (fanart) stmt(db, "UPDATE artist_lookup SET fanart_checked_at = ? WHERE artist_key = ?").run(nowIso(), artistKey)
  // The band's members and their photos (spec 017); re-identifying replaces them (FR-005).
  if (mbid) await fetchMembers(db, artistKey, mbid, { replace: Boolean(identified), refreshPhotos: options.refreshPhotos })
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
          // Spec 018: home videos are never looked up on their own (their names are private); the owner
          // can still search for one by hand in Fix details or with Find cover.
          `SELECT * FROM concert c WHERE c.content_type IS NOT 'home' AND ((match_pinned = 0 AND NOT EXISTS
             (SELECT 1 FROM artwork a WHERE a.concert_id = c.id AND a.origin IN ('online', 'manual', 'folder') AND a.role = 'poster'))
           -- covers fetched before originals were used (TMDb w780/w1280) are fetched again in full quality
           OR EXISTS (SELECT 1 FROM artwork a WHERE a.concert_id = c.id AND a.origin = 'online' AND a.source_ref LIKE 'https://image.tmdb.org/t/p/w%'))`,
        ).all()
  ) as ConcertRow[]
  const artists = (
    options.concertId
      ? stmt(db, `SELECT artist_key, COALESCE(artist_override, scanned_artist) AS name FROM concert WHERE id = ? AND artist_key IS NOT NULL AND artist_key <> '${VARIOUS_KEY}'`).all(options.concertId)
      : stmt(
          db,
          `SELECT c.artist_key, MIN(COALESCE(c.artist_override, c.scanned_artist)) AS name FROM concert c
           WHERE c.artist_key IS NOT NULL AND c.artist_key <> '${VARIOUS_KEY}' AND c.content_type IS NOT 'home' AND NOT EXISTS (SELECT 1 FROM artist_lookup l WHERE l.artist_key = c.artist_key AND (l.pinned = 1 OR l.looked_up_at IS NOT NULL))
           GROUP BY c.artist_key`,
        ).all()
  ) as { artist_key: string; name: string }[]

  const fanartKey = settings.fanart_api_key || null
  // Bands identified earlier that fanart.tv hasn't been asked about yet.
  const forFanart = (
    fanartKey
      ? options.concertId
        ? stmt(db, "SELECT l.artist_key, l.musicbrainz_id, l.display_name FROM artist_lookup l JOIN concert c ON c.artist_key = l.artist_key WHERE c.id = ? AND l.musicbrainz_id IS NOT NULL").all(options.concertId)
        : stmt(db, "SELECT artist_key, musicbrainz_id, display_name FROM artist_lookup WHERE state = 'matched' AND musicbrainz_id IS NOT NULL AND fanart_checked_at IS NULL").all()
      : []
  ) as { artist_key: string; musicbrainz_id: string; display_name: string }[]
  const freshArtists = new Set(artists.map((a) => a.artist_key))
  const fanartOnly = forFanart.filter((a) => !freshArtists.has(a.artist_key))
  // Members (spec 017 M8): bands identified earlier whose members haven't been fetched yet (the backfill),
  // or this concert's band when fetching one concert.
  const forMembers = (
    options.concertId
      ? stmt(db, "SELECT l.artist_key, l.musicbrainz_id, l.display_name FROM artist_lookup l JOIN concert c ON c.artist_key = l.artist_key WHERE c.id = ? AND l.musicbrainz_id IS NOT NULL AND l.state = 'matched'").all(options.concertId)
      : stmt(db, "SELECT artist_key, musicbrainz_id, display_name FROM artist_lookup WHERE state = 'matched' AND musicbrainz_id IS NOT NULL AND members_checked_at IS NULL ORDER BY display_name").all()
  ) as { artist_key: string; musicbrainz_id: string; display_name: string }[]
  const membersOnly = forMembers.filter((a) => !freshArtists.has(a.artist_key))
  // Members whose portrait download failed earlier (throttled, offline): tried again, photos only.
  const photoRetry = options.concertId ? [] : bandsMissingPhotos(db).filter((k) => !freshArtists.has(k) && !membersOnly.some((a) => a.artist_key === k))

  const job: OnlineJob = { state: "running", total: concerts.length + artists.length + fanartOnly.length + membersOnly.length + photoRetry.length + 1, done: 0, current: null, covers: 0, bands: 0, images: 0, notFound: 0, error: null }
  g.__cvOnlineJob = job
  const tmdbKey = settings.tmdb_api_key || null

  void (async () => {
    try {
      for (const a of artists) {
        job.current = a.name
        if (await fetchBand(db, a.artist_key, a.name, undefined, fanartKey, { refreshPhotos: options.force })) job.bands++
        job.done++
      }
      for (const a of membersOnly) {
        job.current = a.display_name
        await fetchMembers(db, a.artist_key, a.musicbrainz_id, { refreshPhotos: options.force })
        job.done++
      }
      for (const key of photoRetry) {
        job.current = key
        job.images += await retryMissingPhotos(db, key)
        job.done++
      }
      for (const a of fanartOnly) {
        job.current = a.display_name
        job.images += (await fetchFanart(db, a.artist_key, a.musicbrainz_id, fanartKey as string)) ?? 0
        job.done++
      }
      for (const c of concerts) {
        const e = effective(c)
        job.current = [e.artist, c.title ?? e.venue].filter(Boolean).join(" — ")
        if (await fetchConcertCover(db, c, tmdbKey)) job.covers++
        else job.notFound++
        job.done++
      }
      // Images stored before shapes were handled: square covers cropped into posters are re-fitted once.
      job.images += await refitArtwork(db, () => (job.current = null))
      // Grade the new backdrops with their measurements (spec 009).
      await measureBackdropsInUse(db).catch(() => 0)
      job.done++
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
