// Bands view (FR-056): concerts grouped by artist, like YouTube Music's artists.

import { slugify } from "../slug.ts"
import type { Db } from "./connection.ts"
import { ensureDerivedUpToDate } from "./concerts.ts"

export type BandSort = "name" | "concerts" | "added"

export type BandSummary = {
  artistKey: string
  name: string
  slug: string
  concerts: number
  genre: string | null
  lastAddedAt: string
  /** A representative concert (most recent) for a poster fallback when there's no band photo. */
  latestConcertId: string
}

export function listBands(db: Db, sort: BandSort = "name"): BandSummary[] {
  ensureDerivedUpToDate(db)
  const rows = db
    .prepare(
      `SELECT c.artist_key AS artistKey,
              (SELECT COALESCE(x.artist_override, x.scanned_artist) FROM concert x WHERE x.artist_key = c.artist_key
               GROUP BY COALESCE(x.artist_override, x.scanned_artist) ORDER BY COUNT(*) DESC LIMIT 1) AS name,
              COUNT(*) AS concerts, MAX(c.added_at) AS lastAddedAt,
              (SELECT y.id FROM concert y WHERE y.artist_key = c.artist_key ORDER BY y.sort_date DESC LIMIT 1) AS latestConcertId,
              (SELECT l.genre FROM artist_lookup l WHERE l.artist_key = c.artist_key) AS genre,
              MIN(c.sort_artist) AS sortName
       FROM concert c WHERE c.artist_key IS NOT NULL GROUP BY c.artist_key`,
    )
    .all() as (Omit<BandSummary, "slug"> & { sortName: string | null })[]
  const bands = rows.map(({ sortName, ...b }) => ({ ...b, slug: slugify(b.name), sortName: sortName ?? b.name.toLowerCase() }))
  bands.sort((a, b) =>
    sort === "concerts" ? b.concerts - a.concerts || a.sortName.localeCompare(b.sortName)
    : sort === "added" ? b.lastAddedAt.localeCompare(a.lastAddedAt)
    : a.sortName.localeCompare(b.sortName),
  )
  return bands.map((b) => ({ artistKey: b.artistKey, name: b.name, slug: b.slug, concerts: b.concerts, genre: b.genre, lastAddedAt: b.lastAddedAt, latestConcertId: b.latestConcertId }))
}

export function findBandBySlug(db: Db, slug: string): BandSummary | null {
  return listBands(db).find((b) => b.slug === slug) ?? null
}
