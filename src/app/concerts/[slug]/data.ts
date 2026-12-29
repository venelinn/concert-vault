// Concert page data, shared by the local page and the published copy (page.publish.tsx).

import type { BandView } from "@/components/AboutBand"
import { existingCachePath } from "@/lib/artwork/process"
import { toView, type ArtworkRow, type ArtworkView } from "@/lib/artwork/repo"
import { effective, effectiveTitle, getConcert } from "@/lib/db/concerts"
import { getDb, type Db } from "@/lib/db/connection"
import { stmt } from "@/lib/db/statements"
import { concertSlug, parseConcertParam } from "@/lib/slug"
import { membersFor } from "@/lib/members/store"
import { concertMembers } from "@/lib/members/view"

/** Resolves a readable slug ("…-374cb2ea") or an old full-UUID link to a concert. */
export function load(param: string) {
  const parsed = parseConcertParam(param)
  if (!parsed) return null
  const db = getDb()
  if ("uuid" in parsed) {
    const concert = getConcert(db, parsed.uuid)
    return concert ? { db, concert } : null
  }
  const matches = stmt(db, "SELECT id FROM concert WHERE id LIKE ? LIMIT 2").all(`${parsed.prefix}%`) as { id: string }[]
  if (matches.length !== 1) return null
  const concert = getConcert(db, matches[0].id)
  return concert ? { db, concert } : null
}

export function canonicalSlug(concert: NonNullable<ReturnType<typeof load>>["concert"]): string {
  const e = effective(concert)
  return concertSlug({ id: concert.id, artist: e.artist, title: effectiveTitle(concert), venue: e.venue, date: e.date })
}

/** "band-show-2016-e73d13b6" rather than a bare id ("e73d13b6" or a full UUID). */
export function isReadableSlug(param: string): boolean {
  const value = decodeURIComponent(param).toLowerCase()
  return !/^[0-9a-f]{8}(?:-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?$/.test(value) && /-[0-9a-f]{8}$/.test(value)
}

/** Only shows an image whose cached file exists — never a broken-image icon. */
export function cached(view: ArtworkView | null): ArtworkView | null {
  return view && existingCachePath(view.id, "sm") ? view : null
}

export function bandFor(db: Db, artistKey: string | null, fallbackName: string | null): BandView | null {
  if (!artistKey) return null
  const row = stmt(db, "SELECT * FROM artist_lookup WHERE artist_key = ? AND state = 'matched'").get(artistKey) as
    | { display_name: string; biography: string | null; bio_source: string | null; genre: string | null; origin_place: string | null; formed_year: number | null; website: string | null }
    | undefined
  if (!row || (!row.biography && !row.genre)) return null
  const photo = stmt(db, "SELECT * FROM artwork WHERE artist_key = ? AND role = 'poster' ORDER BY CASE origin WHEN 'manual' THEN 0 ELSE 1 END LIMIT 1").get(artistKey) as ArtworkRow | undefined
  return {
    name: fallbackName ?? row.display_name,
    biography: row.biography,
    bioSource: row.bio_source,
    genre: row.genre,
    origin: row.origin_place,
    formedYear: row.formed_year,
    website: row.website,
    photo: photo ? cached(toView(photo)) : null,
  }
}

export function moreFromBand(db: Db, concertId: string, artistKey: string | null) {
  if (!artistKey) return []
  return stmt(
    db,
    `SELECT id, COALESCE(artist_override, scanned_artist) AS artist, COALESCE(date_override, scanned_date) AS date,
            NULLIF(COALESCE(venue_override, scanned_venue), '') AS venue, title, artist_key
     FROM concert WHERE artist_key = ? AND id <> ? ORDER BY sort_date DESC`,
  ).all(artistKey, concertId) as { id: string; artist: string | null; date: string | null; venue: string | null; title: string | null; artist_key: string | null }[]
}

/** The concert's members row (spec 017 FR-007): the lineup on its date, at the date's own precision. */
export function membersRowFor(db: Db, artistKey: string | null, date: string | null) {
  return concertMembers(membersFor(db, artistKey), date)
}
