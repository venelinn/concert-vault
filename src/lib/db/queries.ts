// Catalog read queries (contracts/url-state.md). US1: newest first, paginated; US2 extends with
// search, sort and filters.

import { artistKey as artistKeyOf } from "../duplicates/keys.ts"
import { parsePerformers } from "../various.ts"
import { SOUND_TAGS, bestOf, soundTagSql, type ConcertQuality, type SoundTag } from "../scan/quality.ts"
import { normalizeText } from "../search/normalize.ts"
import { QUALITY_TIERS, type CatalogState, type QualityTier } from "../search/url-state.ts"
import { TITLE_SQL, ensureDerivedUpToDate } from "./concerts.ts"
import type { Db } from "./connection.ts"
import { stmt } from "./statements.ts"
import { openDupKeys } from "../duplicates/queries.ts"
import { concertIdsMissing } from "../stats/library.ts"

export type CatalogItem = {
  id: string
  artist: string | null
  date: string | null
  venue: string | null
  city: string | null
  format: string
  mediaType: "audio" | "video"
  status: "present" | "missing"
  hasNotes: boolean
  durationSeconds: number | null
  sourceId: string
  sourceName: string
  artistKey: string | null
  quality: ConcertQuality | null
  title: string | null
  /** A documentary or movie rather than a concert recording. */
  film: boolean
  /** One song, a music video or a short excerpt. */
  clip: boolean
  /** A home video (spec 018): kept out of Concerts, found by search and playlists. */
  home: boolean
  /** In grouped mode: how many of this band's concerts match (≥ 2 means a stacked band card). */
  groupCount?: number
}

export type CatalogPage = { items: CatalogItem[]; total: number; page: number; pageCount: number; pageSize: number }

type Row = {
  id: string
  artist: string | null
  date: string | null
  venue: string | null
  city: string | null
  format: string
  media_type: "audio" | "video"
  status: "present" | "missing"
  has_notes: number
  duration_seconds: number | null
  source_id: string
  source_name: string
  artist_key: string | null
  quality: string | null
  title: string | null
  content_type: string | null
}

/** Concert columns as the UI needs them (effective values), for any query aliasing concerts as `c`. */
const ROW_COLUMNS = `c.id,
         COALESCE(c.artist_override, c.scanned_artist) AS artist,
         COALESCE(c.date_override, c.scanned_date) AS date,
         NULLIF(COALESCE(c.venue_override, c.scanned_venue), '') AS venue,
         NULLIF(COALESCE(c.city_override, c.scanned_city), '') AS city,
         c.format, c.media_type, c.status, (c.notes <> '') AS has_notes, c.duration_seconds,
         c.source_id, c.artist_key, c.quality, ${TITLE_SQL} AS title, c.content_type`

const SELECT = `
  SELECT c.id,
         COALESCE(c.artist_override, c.scanned_artist) AS artist,
         COALESCE(c.date_override, c.scanned_date) AS date,
         NULLIF(COALESCE(c.venue_override, c.scanned_venue), '') AS venue,
         NULLIF(COALESCE(c.city_override, c.scanned_city), '') AS city,
         c.format, c.media_type, c.status, (c.notes <> '') AS has_notes, c.duration_seconds,
         c.source_id, s.name AS source_name, c.artist_key, c.quality, ${TITLE_SQL} AS title, c.content_type
  FROM concert c JOIN source s ON s.id = c.source_id`

export function parseQuality(json: string | null): ConcertQuality | null {
  if (!json) return null
  try {
    return JSON.parse(json) as ConcertQuality
  } catch {
    return null
  }
}

export function toItem(r: Row): CatalogItem {
  return {
    id: r.id,
    artist: r.artist,
    date: r.date,
    venue: r.venue,
    city: r.city,
    format: r.format,
    mediaType: r.media_type,
    status: r.status,
    hasNotes: Boolean(r.has_notes),
    durationSeconds: r.duration_seconds,
    sourceId: r.source_id,
    sourceName: r.source_name,
    artistKey: r.artist_key,
    quality: parseQuality(r.quality),
    title: r.title,
    film: r.content_type === "film",
    clip: r.content_type === "clip",
    home: r.content_type === "home",
  }
}

/** Newest first; unknown dates last (FR-015 default sort). */
export function catalogPage(db: Db, page: number, pageSize = 60): CatalogPage {
  const total = (stmt(db, "SELECT COUNT(*) AS n FROM concert").get() as { n: number }).n
  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pageCount)
  const rows = stmt(
    db,
    `${SELECT} ORDER BY (c.sort_date IS NULL), c.sort_date DESC, c.sort_artist, c.id LIMIT ? OFFSET ?`,
  ).all(pageSize, (current - 1) * pageSize) as Row[]
  return { items: rows.map(toItem), total, page: current, pageCount, pageSize }
}

function likeEscape(word: string): string {
  return word.replace(/[\\%_]/g, (c) => `\\${c}`)
}

/** Search + filters + sort + pagination for the catalog (FR-014–FR-017, FR-057). */
export function catalogQuery(
  db: Db,
  state: CatalogState,
  pageSize = 60,
): CatalogPage & CatalogFacets & { concerts: number } {
  ensureDerivedUpToDate(db)
  const where: string[] = []
  const args: (string | number)[] = []
  for (const word of normalizeText(state.q).split(" ").filter(Boolean).slice(0, 8)) {
    where.push("c.search_text LIKE ? ESCAPE '\\'")
    args.push(`%${likeEscape(word)}%`)
  }
  const marks = (n: number) => Array.from({ length: n }, () => "?").join(", ")
  if (state.genres.length) {
    where.push(`EXISTS (SELECT 1 FROM artist_lookup l WHERE l.artist_key = c.artist_key AND lower(l.genre) IN (${marks(state.genres.length)}))`)
    args.push(...state.genres.map((g) => g.toLowerCase()))
  }
  if (state.quality.length) {
    where.push(`json_extract(c.quality, '$.resolution') IN (${marks(state.quality.length)})`)
    args.push(...state.quality)
  }
  if (state.sound.length) where.push(`(${state.sound.map((tag) => soundTagSql(tag)).join(" OR ")})`)
  if (state.decades.length) {
    where.push(`c.sort_date IS NOT NULL AND CAST(substr(c.sort_date, 1, 3) AS INTEGER) * 10 IN (${marks(state.decades.length)})`)
    args.push(...state.decades)
  }
  if (state.type) where.push(state.type === "film" ? "c.content_type = 'film'" : state.type === "clip" ? "c.content_type = 'clip'" : "c.content_type IS NULL")
  if (state.media) {
    where.push("c.media_type = ?")
    args.push(state.media)
  }
  if (state.dups === "only") {
    const keys = openDupKeys(db)
    where.push(keys.length ? `c.dup_key IN (${keys.map(() => "?").join(", ")})` : "0")
    args.push(...keys)
  }
  if (state.dups === "preferred") {
    where.push("NOT EXISTS (SELECT 1 FROM concert p WHERE c.dup_key IS NOT NULL AND p.dup_key = c.dup_key AND p.is_preferred = 1 AND p.id <> c.id)")
  }
  if (state.missing) {
    where.push("c.id IN (SELECT value FROM json_each(?))")
    args.push(JSON.stringify(concertIdsMissing(db, state.missing, { ignored: state.ignored })))
  }
  if (state.list) where.push("EXISTS (SELECT 1 FROM watchlist_entry w WHERE w.concert_id = c.id)")
  // Spec 013: documentaries live under Documentaries; Concerts shows them only when asked (the Type
  // filter, a search, My list or a Missing check).
  if (!state.type && !state.q && !state.list && !state.missing) where.push("c.content_type IS NOT 'film'")
  // Spec 018: home videos never show in Concerts; a search and My list still find them.
  if (!state.q && !state.list) where.push("c.content_type IS NOT 'home'")
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : ""
  const dir = state.dir === "asc" ? "ASC" : "DESC"
  const order = {
    date: `(c.sort_date IS NULL), c.sort_date ${dir}, c.sort_artist`,
    artist: `(c.sort_artist IS NULL), c.sort_artist ${dir}, c.sort_date DESC`,
    title: `(COALESCE(${TITLE_SQL}, NULLIF(COALESCE(c.venue_override, c.scanned_venue), '')) IS NULL), lower(COALESCE(${TITLE_SQL}, NULLIF(COALESCE(c.venue_override, c.scanned_venue), ''))) ${dir}`,
    added: `c.added_at ${dir}, c.sort_artist`,
  }[state.sort]

  const concerts = (db.prepare(`SELECT COUNT(*) AS n FROM concert c ${whereSql}`).get(...args) as { n: number }).n
  let total: number
  let rows: (Row & { group_count?: number })[]
  let groupBest: (r: Row & { group_count?: number }) => ConcertQuality | null | undefined = () => undefined
  let current: number
  let pageCount: number
  // My list holds individual concerts, so it is never grouped by band.
  if (state.group && !state.list) {
    // One card per band (the best-ranked concert under the current sort) + how many concerts match.
    const ranked = `
      WITH matched AS (
        SELECT c.*, s.name AS source_name FROM concert c JOIN source s ON s.id = c.source_id ${whereSql}
      ), ranked AS (
        SELECT m.*, ROW_NUMBER() OVER (PARTITION BY COALESCE(m.artist_key, m.id) ORDER BY ${order.replace(/c\./g, "m.")}, m.id) AS rn,
               COUNT(*) OVER (PARTITION BY COALESCE(m.artist_key, m.id)) AS group_count
        FROM matched m
      )`
    total = (db.prepare(`${ranked} SELECT COUNT(*) AS n FROM ranked WHERE rn = 1`).get(...args) as { n: number }).n
    pageCount = Math.max(1, Math.ceil(total / pageSize))
    current = Math.min(Math.max(1, state.page), pageCount)
    rows = db
      .prepare(`${ranked} SELECT ${ROW_COLUMNS}, c.source_name, c.group_count FROM ranked c WHERE rn = 1 ORDER BY ${order}, c.id LIMIT ? OFFSET ?`)
      .all(...args, pageSize, (current - 1) * pageSize) as (Row & { group_count: number })[]
    // A band card shows the best picture and sound of any of its matching concerts.
    const groupQualities = new Map<string, ConcertQuality[]>()
    for (const r of db.prepare(`${ranked} SELECT COALESCE(artist_key, id) AS g, quality FROM ranked WHERE group_count > 1`).all(...args) as { g: string; quality: string | null }[]) {
      const q = parseQuality(r.quality)
      if (q) (groupQualities.get(r.g) ?? groupQualities.set(r.g, []).get(r.g)!).push(q)
    }
    groupBest = (r) => ((r.group_count ?? 0) > 1 ? bestOf(groupQualities.get(r.artist_key ?? r.id) ?? []) : undefined)
  } else {
    total = concerts
    pageCount = Math.max(1, Math.ceil(total / pageSize))
    current = Math.min(Math.max(1, state.page), pageCount)
    rows = db.prepare(`${SELECT} ${whereSql} ORDER BY ${order}, c.id LIMIT ? OFFSET ?`).all(...args, pageSize, (current - 1) * pageSize) as Row[]
  }
  const facets = catalogFacets(db)
  return {
    items: rows.map((r) => {
      const item = toItem(r)
      const best = groupBest(r)
      return { ...item, groupCount: r.group_count, ...(best !== undefined && { quality: best }) }
    }),
    total,
    concerts,
    page: current,
    pageCount,
    pageSize,
    ...facets,
  }
}

/** Filter options with how many concerts each has in the whole catalog (Filters panel). */
export type CatalogFacets = {
  genres: { genre: string; count: number }[]
  qualities: { quality: QualityTier; count: number }[]
  /** Sound tags that some concert has, with how many. */
  sounds: { sound: SoundTag; count: number }[]
  decades: { decade: number; count: number }[]
  /** How many concert recordings, documentaries / movies and clips (the Type filter shows with two or more kinds). */
  types: { concert: number; film: number; clip: number }
}

export function catalogFacets(db: Db): CatalogFacets {
  const genres = stmt(
    db,
    `SELECT l.genre AS genre, COUNT(*) AS count FROM concert c JOIN artist_lookup l ON l.artist_key = c.artist_key
     WHERE l.genre IS NOT NULL AND l.genre <> '' GROUP BY lower(l.genre) ORDER BY count DESC, l.genre`,
  ).all() as { genre: string; count: number }[]
  const byTier = new Map(
    (stmt(db, "SELECT json_extract(quality, '$.resolution') AS quality, COUNT(*) AS count FROM concert WHERE quality IS NOT NULL AND content_type IS NOT 'home' GROUP BY 1").all() as { quality: string | null; count: number }[]).map(
      (r) => [r.quality, r.count],
    ),
  )
  const qualities = QUALITY_TIERS.filter((q) => byTier.has(q)).map((quality) => ({ quality, count: byTier.get(quality) ?? 0 }))
  const soundCounts = stmt(db, `SELECT ${SOUND_TAGS.map((tag, i) => `SUM(${soundTagSql(tag, "quality")}) AS s${i}`).join(", ")} FROM concert WHERE quality IS NOT NULL AND content_type IS NOT 'home'`).get() as Record<string, number | null>
  const sounds = SOUND_TAGS.map((sound, i) => ({ sound, count: soundCounts[`s${i}`] ?? 0 })).filter((s) => s.count > 0)
  const decades = stmt(
    db,
    "SELECT CAST(substr(sort_date, 1, 3) AS INTEGER) * 10 AS decade, COUNT(*) AS count FROM concert WHERE sort_date IS NOT NULL AND content_type IS NOT 'home' GROUP BY decade ORDER BY decade DESC",
  ).all() as { decade: number; count: number }[]
  const types = stmt(db, "SELECT SUM(content_type IS NULL) AS concert, SUM(content_type = 'film') AS film, SUM(content_type = 'clip') AS clip FROM concert").get() as { concert: number | null; film: number | null; clip: number | null }
  return { genres: genres.map((g) => ({ ...g })), qualities, sounds, decades: decades.map((d) => ({ ...d })), types: { concert: types.concert ?? 0, film: types.film ?? 0, clip: types.clip ?? 0 } }
}

/** All concerts of one band, newest first (band page). */
export function concertsByArtist(db: Db, artistKey: string): CatalogItem[] {
  ensureDerivedUpToDate(db)
  return (db.prepare(`${SELECT} WHERE c.artist_key = ? ORDER BY (c.sort_date IS NULL), c.sort_date DESC, c.id`).all(artistKey) as Row[]).map(toItem)
}

/** Multi-artist events this band played at (its name is in their performers list), newest first. */
export function eventsWithPerformer(db: Db, artistKey: string): CatalogItem[] {
  const rows = db.prepare("SELECT id, performers FROM concert WHERE performers IS NOT NULL AND content_type IS NOT 'home' AND (artist_key IS NULL OR artist_key <> ?)").all(artistKey) as { id: string; performers: string }[]
  const ids = rows.filter((r) => parsePerformers(r.performers).some((p) => artistKeyOf(p) === artistKey)).map((r) => r.id)
  return catalogItemsByIds(db, ids).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))
}

/** Catalog items for the given concert ids, in the order given (unknown ids are skipped). */
export function catalogItemsByIds(db: Db, ids: string[]): CatalogItem[] {
  if (ids.length === 0) return []
  const rows = db.prepare(`${SELECT} WHERE c.id IN (${ids.map(() => "?").join(",")})`).all(...ids) as Row[]
  const byId = new Map(rows.map((r) => [r.id, toItem(r)]))
  return ids.flatMap((id) => byId.get(id) ?? [])
}

export function sourceCount(db: Db): number {
  return (stmt(db, "SELECT COUNT(*) AS n FROM source").get() as { n: number }).n
}

/** Every concert with the columns the published copy sorts/filters on in the browser (FR-061). */
export function publishedItems(db: Db): (CatalogItem & { searchText: string; sortDate: string | null; sortArtist: string | null; addedAt: string; genre: string | null; totalBytes: number })[] {
  ensureDerivedUpToDate(db)
  const rows = db
    .prepare(
      `${SELECT.replace("FROM concert c", ", c.search_text, c.sort_date, c.sort_artist, c.added_at, (SELECT lower(l.genre) FROM artist_lookup l WHERE l.artist_key = c.artist_key AND l.genre IS NOT NULL AND l.genre <> '') AS genre, c.total_bytes FROM concert c")}`,
    )
    .all() as (Row & { search_text: string; sort_date: string | null; sort_artist: string | null; added_at: string; genre: string | null; total_bytes: number | null })[]
  return rows.map((r) => ({ ...toItem(r), searchText: r.search_text, sortDate: r.sort_date, sortArtist: r.sort_artist, addedAt: r.added_at, genre: r.genre, totalBytes: r.total_bytes ?? 0 }))
}

const TIER_ORDER: Record<string, number> = { "4K": 3, "Full HD": 2, HD: 1, SD: 0 }

/** Best resolution among each band's concerts (for a band group card's corner label). */
export function bestResolutionByArtist(db: Db, artistKeys: string[]): Map<string, ConcertQuality["resolution"]> {
  const out = new Map<string, ConcertQuality["resolution"]>()
  if (artistKeys.length === 0) return out
  const rows = db
    .prepare(`SELECT artist_key, quality FROM concert WHERE quality IS NOT NULL AND artist_key IN (${artistKeys.map(() => "?").join(",")})`)
    .all(...artistKeys) as { artist_key: string; quality: string }[]
  for (const r of rows) {
    const res = parseQuality(r.quality)?.resolution
    if (!res) continue
    const best = out.get(r.artist_key)
    if (!best || TIER_ORDER[res] > TIER_ORDER[best]) out.set(r.artist_key, res)
  }
  return out
}

/** Band genre (as written, e.g. "Heavy Metal") by artist key, for the list view. */
export function genresFor(db: Db, artistKeys: string[]): Record<string, string> {
  if (artistKeys.length === 0) return {}
  const rows = db
    .prepare(`SELECT artist_key AS key, genre FROM artist_lookup WHERE genre IS NOT NULL AND genre <> '' AND artist_key IN (${artistKeys.map(() => "?").join(",")})`)
    .all(...artistKeys) as { key: string; genre: string }[]
  return Object.fromEntries(rows.map((r) => [r.key, r.genre]))
}

export type DetailOptions = { bands: { name: string; count: number }[]; venues: string[]; cities: string[] }

/** What the Details editor suggests while typing: bands (most concerts first), venues and cities already in the catalog. */
export function detailOptions(db: Db): DetailOptions {
  const bands = db
    .prepare(
      `SELECT (SELECT COALESCE(x.artist_override, x.scanned_artist) FROM concert x WHERE x.artist_key = c.artist_key
               GROUP BY COALESCE(x.artist_override, x.scanned_artist) ORDER BY COUNT(*) DESC LIMIT 1) AS name, COUNT(*) AS count
       FROM concert c WHERE c.artist_key IS NOT NULL GROUP BY c.artist_key ORDER BY count DESC, name`,
    )
    .all() as { name: string; count: number }[]
  const plainBands = bands.map((b) => ({ name: b.name, count: b.count }))
  const distinct = (column: "venue" | "city") =>
    (
      db
        .prepare(
          `SELECT v FROM (SELECT NULLIF(TRIM(COALESCE(${column}_override, scanned_${column})), '') AS v FROM concert)
           WHERE v IS NOT NULL GROUP BY lower(v) ORDER BY COUNT(*) DESC, v LIMIT 400`,
        )
        .all() as { v: string }[]
    ).map((r) => r.v)
  // Plain objects: SQLite rows have no prototype and can't be passed to client components.
  return { bands: plainBands, venues: distinct("venue"), cities: distinct("city") }
}
