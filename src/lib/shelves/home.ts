// Home screen data (FR-038): a featured concert and generated shelves. Shelves link to the matching
// catalog view; empty shelves are dropped.

import { TITLE_SQL, ensureDerivedUpToDate } from "../db/concerts.ts"
import type { Db } from "../db/connection.ts"
import { catalogItemsByIds, toItem, type CatalogItem } from "../db/queries.ts"
import { continueWatchingIds } from "../db/progress.ts"
import { serializeCatalogState } from "../search/url-state.ts"
import type { BackdropGrade } from "../artwork/backdrop-grade.ts"
import { resolvedBackdrops } from "../stats/backdrops.ts"

const LIMIT = 24

const SELECT = `
  SELECT c.id,
         COALESCE(c.artist_override, c.scanned_artist) AS artist,
         COALESCE(c.date_override, c.scanned_date) AS date,
         NULLIF(COALESCE(c.venue_override, c.scanned_venue), '') AS venue,
         NULLIF(COALESCE(c.city_override, c.scanned_city), '') AS city,
         c.format, c.media_type, c.status, (c.notes <> '') AS has_notes, c.duration_seconds,
         c.source_id, s.name AS source_name, c.artist_key, c.quality, ${TITLE_SQL} AS title, c.content_type
  FROM concert c JOIN source s ON s.id = c.source_id`

export type HomeShelf = { id: string; titleKey: string; titleValues?: Record<string, string | number>; seeAll: string | null; items: CatalogItem[] }

/** A shelf's items. Home videos (spec 018) stay out, except where the owner put them (My list). */
function rows(db: Db, where: string, order: string, ...args: (string | number)[]): CatalogItem[] {
  return homeRows(db, `${where ? `(${where}) AND ` : ""}c.content_type IS NOT 'home'`, order, ...args)
}

function homeRows(db: Db, where: string, order: string, ...args: (string | number)[]): CatalogItem[] {
  return (db.prepare(`${SELECT} ${where ? `WHERE ${where}` : ""} ORDER BY ${order} LIMIT ${LIMIT}`).all(...args) as Parameters<typeof toItem>[0][]).map(toItem)
}

const catalog = (state: Parameters<typeof serializeCatalogState>[0]) => {
  const q = serializeCatalogState(state)
  return q ? `/catalog?${q}` : "/catalog"
}

/** How many concerts the Home hero rotates through (web and TV). */
export const FEATURED_COUNT = 4

/** A small seeded random generator (mulberry32), so the day's picks are the same everywhere. */
function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Featured concerts of the day ("Featured tonight", web and TV): up to `count`, shuffled by a date seed
 * so they change daily and are the same on every screen, among concerts whose backdrop, the one the
 * hero actually shows, is graded good (spec 009: a real backdrop, Full HD or larger, not a video frame,
 * a poster or a cover on blur, no side bars, not nearly black or blurry). A backdrop kept despite a
 * lower grade doesn't count. Different bands first. If too few are good: soft backdrops, then any
 * backdrop of the concert's own, then the newest concert.
 */
export function featuredConcertIds(db: Db, today = new Date(), count = FEATURED_COUNT): string[] {
  const random = seeded(Number(today.toISOString().slice(0, 10).replace(/-/g, "")))
  const shuffle = <T>(list: T[]): T[] => {
    const out = [...list]
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[out[i], out[j]] = [out[j], out[i]]
    }
    return out
  }
  const { list } = resolvedBackdrops(db)
  const picked: string[] = []
  const bands = new Set<string>()
  const take = (candidates: { id: string; band: string | null }[], newBandOnly: boolean) => {
    for (const c of candidates) {
      if (picked.length >= count) return
      if (picked.includes(c.id) || (newBandOnly && c.band !== null && bands.has(c.band))) continue
      picked.push(c.id)
      if (c.band) bands.add(c.band)
    }
  }
  const tier = (grade: BackdropGrade) => shuffle(list.filter((b) => b.graded.grade === grade).map((b) => ({ id: b.concert.id, band: b.concert.artist_key })))
  const good = tier("good")
  const soft = tier("soft")
  take(good, true)
  take(soft, true)
  take(good, false)
  take(soft, false)
  if (picked.length > 0) return picked
  const own = (db.prepare(`SELECT c.id FROM concert c WHERE EXISTS (SELECT 1 FROM artwork a WHERE a.concert_id = c.id AND a.role = 'backdrop') AND c.content_type IS NOT 'home' ORDER BY c.id`).all() as { id: string }[]).map((r) => r.id)
  if (own.length > 0) return shuffle(own).slice(0, count)
  const newest = (db.prepare("SELECT id FROM concert WHERE content_type IS NOT 'home' ORDER BY added_at DESC LIMIT 1").get() as { id: string } | undefined)?.id
  return newest ? [newest] : []
}

/** The first featured concert (kept for callers that show one). */
export function featuredConcertId(db: Db, today = new Date()): string | null {
  return featuredConcertIds(db, today, 1)[0] ?? null
}

export function homeShelves(db: Db): HomeShelf[] {
  ensureDerivedUpToDate(db)
  const shelves: HomeShelf[] = [
    // Started on a TV but not finished, most recently played first (FR-021).
    { id: "continue", titleKey: "continueWatching", seeAll: null, items: catalogItemsByIds(db, continueWatchingIds(db, 200)).filter((i) => !i.home).slice(0, LIMIT) },
    {
      id: "my-list",
      titleKey: "myList",
      seeAll: catalog({ list: true }),
      items: rows(db, "c.id IN (SELECT concert_id FROM watchlist_entry)", "(SELECT w.added_at FROM watchlist_entry w WHERE w.concert_id = c.id) DESC, c.id"),
    },
    { id: "recent", titleKey: "recent", seeAll: catalog({ sort: "added", dir: "desc" }), items: rows(db, "", "c.added_at DESC, c.sort_date DESC") },
    { id: "atmos", titleKey: "atmos", seeAll: null, items: rows(db, `json_extract(c.quality, '$.atmos') = 1`, "c.sort_date DESC") },
    {
      id: "uhd",
      titleKey: "uhd",
      seeAll: null,
      items: rows(db, `json_extract(c.quality, '$.resolution') = '4K' OR json_extract(c.quality, '$.hdr') IS NOT NULL`, "c.sort_date DESC"),
    },
  ]
  const genres = db
    .prepare(
      `SELECT l.genre AS genre FROM concert c JOIN artist_lookup l ON l.artist_key = c.artist_key
       WHERE l.genre IS NOT NULL AND l.genre <> '' GROUP BY lower(l.genre) ORDER BY COUNT(*) DESC LIMIT 3`,
    )
    .all() as { genre: string }[]
  for (const { genre } of genres) {
    shelves.push({
      id: `genre-${genre}`,
      titleKey: "genre",
      titleValues: { genre },
      seeAll: catalog({ genres: [genre] }),
      items: rows(db, "EXISTS (SELECT 1 FROM artist_lookup l WHERE l.artist_key = c.artist_key AND lower(l.genre) = lower(?))", "c.sort_date DESC", genre),
    })
  }
  const decades = db
    .prepare(`SELECT DISTINCT (CAST(substr(sort_date, 1, 4) AS INTEGER) / 10) * 10 AS decade FROM concert WHERE sort_date IS NOT NULL AND content_type IS NOT 'home' ORDER BY decade DESC LIMIT 4`)
    .all() as { decade: number }[]
  for (const { decade } of decades) {
    shelves.push({
      id: `decade-${decade}`,
      titleKey: "decade",
      titleValues: { decade },
      seeAll: catalog({ decades: [decade] }),
      items: rows(db, "substr(c.sort_date, 1, 4) BETWEEN ? AND ?", "c.sort_date DESC", String(decade), String(decade + 9)),
    })
  }
  shelves.push({ id: "incomplete", titleKey: "incomplete", seeAll: null, items: rows(db, "c.artist_key IS NULL OR c.sort_date IS NULL", "c.added_at DESC") })
  return shelves.filter((s) => s.items.length > 0)
}
