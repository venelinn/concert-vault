// Library stats (FR-067, FR-068): totals, how complete each concert's details are, and breakdowns.
// One pass over the catalog; the same checks back the catalog's `missing=` filter, so a count on the
// Stats page and the list it links to always agree.

import type { Db } from "../db/connection.ts"
import { effective, ensureDerivedUpToDate, type ConcertRow } from "../db/concerts.ts"
import { ignoredDetails } from "../db/missing-ignore.ts"
import { openGroupCount } from "../duplicates/queries.ts"
import type { ConcertQuality } from "../scan/quality.ts"
import { resolutionTier } from "../resolution-tone.ts"
import { buildSetlist } from "../setlist.ts"
import { VARIOUS_KEY } from "../various.ts"

/** A detail a concert can be missing. "complete" = has every detail in COMPLETE_KEYS. */
export type MissingKey = "artist" | "date" | "venue" | "city" | "cover" | "band" | "setlist" | "files"
export const MISSING_KEYS: readonly MissingKey[] = ["artist", "date", "venue", "city", "cover", "band", "setlist", "files"]
/**
 * What "complete" means: the details a concert page needs. A setlist and a city aren't required (many
 * shows have no chapters, and most file names carry no city); both still count in the headline.
 */
export const COMPLETE_KEYS: readonly MissingKey[] = ["artist", "date", "venue", "cover", "band"]
export type MissingFilter = MissingKey | "incomplete"

export type Bucket = { label: string; count: number }

export type LibraryStats = {
  concerts: number
  artists: number
  files: number
  bytes: number
  seconds: number
  sources: number
  withNotes: number
  duplicateGroups: number
  complete: number
  missing: Record<MissingKey, number>
  /** Gaps the owner chose to ignore (not counted in `missing`). */
  ignored: Record<MissingKey, number>
  resolution: Bucket[]
  highlights: { key: "dolbyVision" | "hdr" | "atmos" | "dtsx" | "surround" | "lossless"; count: number }[]
  decades: Bucket[]
  genres: Bucket[]
  sourceCounts: Bucket[]
  /** The cities with the most concerts (spelling and case folded together), most first. */
  cities: Bucket[]
  withCity: number
}

type Row = Pick<ConcertRow, "id" | "artist_key" | "artist_override" | "scanned_artist" | "date_override" | "scanned_date" | "venue_override" | "scanned_venue" | "city_override" | "scanned_city" | "status" | "total_bytes" | "duration_seconds" | "quality" | "notes" | "title" | "content_type"> & {
  has_cover: number
  band_matched: number
  band_ignored: number
  source_name: string
}

type FileRow = { concert_id: string; rel_path: string; chapters: string | null; duration_seconds: number | null }

function rows(db: Db): Row[] {
  ensureDerivedUpToDate(db)
  return db
    .prepare(
      `SELECT c.id, c.artist_key, c.artist_override, c.scanned_artist, c.date_override, c.scanned_date, c.venue_override, c.scanned_venue,
              c.city_override, c.scanned_city, c.status, c.total_bytes, c.duration_seconds, c.quality, c.notes, c.title, c.content_type, s.name AS source_name,
              -- A real poster (online, added by hand, from the folder), or any image the owner picked as
              -- the cover in Fix details (a video frame chosen on purpose counts; an automatic one doesn't).
              (EXISTS (SELECT 1 FROM artwork a WHERE a.concert_id = c.id AND a.role = 'poster' AND a.origin IN ('online', 'manual', 'folder'))
               OR EXISTS (SELECT 1 FROM artwork a WHERE a.id = c.poster_artwork_id AND a.role = 'poster')) AS has_cover,
              EXISTS (SELECT 1 FROM artist_lookup l WHERE l.artist_key = c.artist_key AND l.state = 'matched') AS band_matched,
              -- Ignored by the owner ('rejected': not a band to look up).
              EXISTS (SELECT 1 FROM artist_lookup l WHERE l.artist_key = c.artist_key AND l.state = 'rejected') AS band_ignored
       FROM concert c JOIN source s ON s.id = c.source_id
       WHERE c.content_type IS NOT 'home'`,
    )
    .all() as Row[]
}

function setlistIds(db: Db): Set<string> {
  const byConcert = new Map<string, FileRow[]>()
  for (const f of db.prepare("SELECT concert_id, rel_path, chapters, duration_seconds FROM media_file").all() as FileRow[]) {
    const list = byConcert.get(f.concert_id)
    if (list) list.push(f)
    else byConcert.set(f.concert_id, [f])
  }
  const ids = new Set<string>()
  for (const [id, files] of byConcert) if (buildSetlist(files)) ids.add(id)
  return ids
}

function missingOf(r: Row, setlists: Set<string>): Record<MissingKey, boolean> {
  const e = effective(r)
  return {
    artist: !e.artist,
    date: !e.date,
    // A documentary, movie or clip has no venue to fill in.
    venue: !e.venue && r.content_type === null,
    // Where it was; a documentary, movie or clip has none.
    city: !e.city && r.content_type === null,
    cover: r.has_cover !== 1,
    // "Various Artists" (multi-artist events) has no band to look up.
    band: r.band_matched !== 1 && r.artist_key !== VARIOUS_KEY,
    // A documentary, movie or clip has no setlist to fill in.
    setlist: !setlists.has(r.id) && r.content_type === null,
    files: r.status === "missing",
  }
}

type Gaps = { missing: Record<MissingKey, boolean>; ignored: Record<MissingKey, boolean> }

/** What a concert lacks, split into gaps still open and gaps the owner ignored (an ignored band for band info). */
function gapsOf(r: Row, setlists: Set<string>, ignores: Map<string, Set<string>>): Gaps {
  const all = missingOf(r, setlists)
  const own = ignores.get(r.id)
  const ignored = Object.fromEntries(MISSING_KEYS.map((k) => [k, all[k] && (k === "band" ? r.band_ignored === 1 : own?.has(k) === true)])) as Record<MissingKey, boolean>
  const missing = Object.fromEntries(MISSING_KEYS.map((k) => [k, all[k] && !ignored[k]])) as Record<MissingKey, boolean>
  return { missing, ignored }
}

const isIncomplete = (m: Record<MissingKey, boolean>) => COMPLETE_KEYS.some((k) => m[k])

/** Ids of the concerts a `missing=` catalog filter shows; with `ignored`, those whose gap the owner ignored. */
export function concertIdsMissing(db: Db, filter: MissingFilter, { ignored = false }: { ignored?: boolean } = {}): string[] {
  const setlists = setlistIds(db)
  const ignores = ignoredDetails(db)
  return rows(db)
    .filter((r) => {
      const gaps = gapsOf(r, setlists, ignores)
      const m = ignored ? gaps.ignored : gaps.missing
      return filter === "incomplete" ? isIncomplete(m) : m[filter]
    })
    .map((r) => r.id)
}

function parseQuality(json: string | null): ConcertQuality | null {
  if (!json) return null
  try {
    return JSON.parse(json) as ConcertQuality
  } catch {
    return null
  }
}

function tally(map: Map<string, number>, key: string): void {
  map.set(key, (map.get(key) ?? 0) + 1)
}

const sortedBuckets = (map: Map<string, number>): Bucket[] =>
  [...map].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))

/** The spelling seen most often; on a tie, the capitalised one ("London" over "london"). */
function usualSpelling(spellings: Map<string, number>): string {
  return [...spellings].sort(([a, n], [b, m]) => m - n || a.localeCompare(b, "en", { caseFirst: "upper" }))[0][0]
}

/** How many cities the Stats card ranks. */
const CITY_ROWS = 8

/** Shown as three tiers: Full HD counts as HD (src/lib/resolution-tone.ts). */
const RESOLUTIONS = ["4K", "HD", "SD"] as const

export function libraryStats(db: Db): LibraryStats {
  const all = rows(db)
  const setlists = setlistIds(db)
  const ignores = ignoredDetails(db)
  const missing = Object.fromEntries(MISSING_KEYS.map((k) => [k, 0])) as Record<MissingKey, number>
  const ignored = Object.fromEntries(MISSING_KEYS.map((k) => [k, 0])) as Record<MissingKey, number>
  const resolution = new Map<string, number>()
  const decades = new Map<string, number>()
  const sourceCounts = new Map<string, number>()
  /** Cities by folded name, each keeping the spelling seen most often. */
  const cities = new Map<string, { count: number; spellings: Map<string, number> }>()
  const artists = new Set<string>()
  const highlights = { dolbyVision: 0, hdr: 0, atmos: 0, dtsx: 0, surround: 0, lossless: 0 }
  let complete = 0
  let bytes = 0
  let seconds = 0
  let withNotes = 0
  let withCity = 0

  for (const r of all) {
    const { missing: m, ignored: skipped } = gapsOf(r, setlists, ignores)
    for (const k of MISSING_KEYS) {
      if (m[k]) missing[k]++
      if (skipped[k]) ignored[k]++
    }
    if (!isIncomplete(m)) complete++
    bytes += r.total_bytes ?? 0
    seconds += r.duration_seconds ?? 0
    if (r.notes?.trim()) withNotes++
    tally(sourceCounts, r.source_name)

    const city = effective(r).city?.trim()
    if (city) {
      withCity++
      const key = city.toLocaleLowerCase("en")
      const entry = cities.get(key) ?? { count: 0, spellings: new Map<string, number>() }
      entry.count++
      tally(entry.spellings, city)
      cities.set(key, entry)
    }

    const year = effective(r).date?.slice(0, 4)
    if (year && /^\d{4}$/.test(year)) tally(decades, `${year.slice(0, 3)}0s`)

    const q = parseQuality(r.quality)
    const tier = resolutionTier(q?.resolution)
    if (tier) tally(resolution, tier)
    if (q?.hdr === "DV" || q?.hdr === "DV+HDR10") highlights.dolbyVision++
    else if (q?.hdr) highlights.hdr++
    if (q?.atmos) highlights.atmos++
    if (q?.dtsx) highlights.dtsx++
    if (q?.channels === "5.1" || q?.channels === "7.1") highlights.surround++
    if (q?.lossless) highlights.lossless++

    // Various Artists (multi-artist events) isn't a band.
    if (r.artist_key && r.artist_key !== VARIOUS_KEY) artists.add(r.artist_key)
  }

  const genres = db
    .prepare(
      `SELECT l.genre AS label, COUNT(*) AS count FROM concert c JOIN artist_lookup l ON l.artist_key = c.artist_key
       WHERE l.genre IS NOT NULL AND l.genre <> '' GROUP BY lower(l.genre) ORDER BY count DESC, l.genre LIMIT 10`,
    )
    .all() as Bucket[]

  return {
    concerts: all.length,
    artists: artists.size,
    files: (db.prepare("SELECT COUNT(*) AS n FROM media_file").get() as { n: number }).n,
    bytes,
    seconds,
    sources: sourceCounts.size,
    withNotes,
    duplicateGroups: openGroupCount(db),
    complete,
    missing,
    ignored,
    resolution: RESOLUTIONS.filter((k) => resolution.has(k)).map((label) => ({ label, count: resolution.get(label) ?? 0 })),
    highlights: (Object.keys(highlights) as (keyof typeof highlights)[]).filter((k) => highlights[k] > 0).map((key) => ({ key, count: highlights[key] })),
    decades: [...decades].map(([label, count]) => ({ label, count })).sort((a, b) => a.label.localeCompare(b.label)),
    genres: genres.map((g) => ({ ...g })),
    sourceCounts: sortedBuckets(sourceCounts),
    withCity,
    cities: sortedBuckets(new Map([...cities.values()].map((c) => [usualSpelling(c.spellings), c.count]))).slice(0, CITY_ROWS),
  }
}
