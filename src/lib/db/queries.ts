// Catalog read queries (contracts/url-state.md). US1: newest first, paginated; US2 extends with
// search, sort and filters.

import type { ConcertQuality } from "../scan/quality.ts"
import { normalizeText } from "../search/normalize.ts"
import type { CatalogState } from "../search/url-state.ts"
import { ensureDerivedUpToDate } from "./concerts.ts"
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
}

/** Concert columns as the UI needs them (effective values), for any query aliasing concerts as `c`. */
const ROW_COLUMNS = `c.id,
         COALESCE(c.artist_override, c.scanned_artist) AS artist,
         COALESCE(c.date_override, c.scanned_date) AS date,
         NULLIF(COALESCE(c.venue_override, c.scanned_venue), '') AS venue,
         NULLIF(COALESCE(c.city_override, c.scanned_city), '') AS city,
         c.format, c.media_type, c.status, (c.notes <> '') AS has_notes, c.duration_seconds,
         c.source_id, c.artist_key, c.quality, c.title`

const SELECT = `
  SELECT c.id,
         COALESCE(c.artist_override, c.scanned_artist) AS artist,
         COALESCE(c.date_override, c.scanned_date) AS date,
         NULLIF(COALESCE(c.venue_override, c.scanned_venue), '') AS venue,
         NULLIF(COALESCE(c.city_override, c.scanned_city), '') AS city,
         c.format, c.media_type, c.status, (c.notes <> '') AS has_notes, c.duration_seconds,
         c.source_id, s.name AS source_name, c.artist_key, c.quality, c.title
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
): CatalogPage & { genres: { genre: string; count: number }[]; concerts: number } {
  ensureDerivedUpToDate(db)
  const where: string[] = []
  const args: (string | number)[] = []
  for (const word of normalizeText(state.q).split(" ").filter(Boolean).slice(0, 8)) {
    where.push("c.search_text LIKE ? ESCAPE '\\'")
    args.push(`%${likeEscape(word)}%`)
  }
  if (state.genre) {
    where.push("EXISTS (SELECT 1 FROM artist_lookup l WHERE l.artist_key = c.artist_key AND lower(l.genre) = lower(?))")
    args.push(state.genre)
  }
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
    args.push(JSON.stringify(concertIdsMissing(db, state.missing)))
  }
  if (state.list) where.push("EXISTS (SELECT 1 FROM watchlist_entry w WHERE w.concert_id = c.id)")
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : ""
  const dir = state.dir === "asc" ? "ASC" : "DESC"
  const order = {
    date: `(c.sort_date IS NULL), c.sort_date ${dir}, c.sort_artist`,
    artist: `(c.sort_artist IS NULL), c.sort_artist ${dir}, c.sort_date DESC`,
    title: `(COALESCE(c.title, NULLIF(COALESCE(c.venue_override, c.scanned_venue), '')) IS NULL), lower(COALESCE(c.title, NULLIF(COALESCE(c.venue_override, c.scanned_venue), ''))) ${dir}`,
    added: `c.added_at ${dir}, c.sort_artist`,
  }[state.sort]

  const concerts = (db.prepare(`SELECT COUNT(*) AS n FROM concert c ${whereSql}`).get(...args) as { n: number }).n
  let total: number
  let rows: (Row & { group_count?: number })[]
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
  } else {
    total = concerts
    pageCount = Math.max(1, Math.ceil(total / pageSize))
    current = Math.min(Math.max(1, state.page), pageCount)
    rows = db.prepare(`${SELECT} ${whereSql} ORDER BY ${order}, c.id LIMIT ? OFFSET ?`).all(...args, pageSize, (current - 1) * pageSize) as Row[]
  }
  const genres = (
    stmt(
      db,
      `SELECT l.genre AS genre, COUNT(*) AS count FROM concert c JOIN artist_lookup l ON l.artist_key = c.artist_key
       WHERE l.genre IS NOT NULL AND l.genre <> '' GROUP BY lower(l.genre) ORDER BY count DESC, l.genre`,
    ).all() as { genre: string; count: number }[]
  ).map((g) => ({ ...g }))
  return {
    items: rows.map((r) => ({ ...toItem(r), groupCount: r.group_count })),
    total,
    concerts,
    page: current,
    pageCount,
    pageSize,
    genres,
  }
}

/** All concerts of one band, newest first (band page). */
export function concertsByArtist(db: Db, artistKey: string): CatalogItem[] {
  ensureDerivedUpToDate(db)
  return (db.prepare(`${SELECT} WHERE c.artist_key = ? ORDER BY (c.sort_date IS NULL), c.sort_date DESC, c.id`).all(artistKey) as Row[]).map(toItem)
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
