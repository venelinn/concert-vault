// The concerts missing a band, date or venue and what could fill them (src/lib/fix/suggest.ts), read from
// the catalog database. Local only: the file names it reads never leave the Mac.

import type { Db } from "../db/connection.ts"
import { ignoredDetails } from "../db/missing-ignore.ts"
import { VARIOUS_KEY } from "../various.ts"
import { suggestArtist, suggestClip, suggestDetails, suggestType, type Suggestion } from "./suggest.ts"

export type ConcertSuggestions = {
  id: string
  artist: string | null
  title: string | null
  venue: string | null
  city: string | null
  date: string | null
  suggestions: Suggestion[]
}

export function concertSuggestions(db: Db): ConcertSuggestions[] {
  const rows = db
    .prepare(
      `SELECT c.id, c.source_id, c.rel_path, c.title, c.plot, c.artist_key, c.content_type, c.media_type, c.duration_seconds,
              (SELECT COUNT(*) FROM media_file m WHERE m.concert_id = c.id) AS files,
              (SELECT COUNT(*) FROM media_file m WHERE m.concert_id = c.id AND m.chapters IS NOT NULL AND m.chapters <> '[]') AS chaptered,
              COALESCE(c.artist_override, c.scanned_artist) AS artist,
              COALESCE(c.date_override, c.scanned_date) AS date,
              NULLIF(COALESCE(c.venue_override, c.scanned_venue), '') AS venue,
              NULLIF(COALESCE(c.city_override, c.scanned_city), '') AS city,
              (c.artist_key IS NOT NULL AND c.artist_key <> '${VARIOUS_KEY}' AND NOT EXISTS
                 (SELECT 1 FROM artist_lookup l WHERE l.artist_key = c.artist_key AND l.state IN ('matched', 'rejected'))) AS band_missing
       FROM concert c
       WHERE c.content_type IS NOT 'home'
       ORDER BY c.sort_artist, c.id`,
    )
    .all() as { id: string; source_id: string; rel_path: string; title: string | null; plot: string | null; artist_key: string | null; artist: string | null; date: string | null; venue: string | null; city: string | null; band_missing: number; content_type: string | null; media_type: string; duration_seconds: number | null; files: number; chaptered: number }[]
  // Bands that are already in the catalog (by artist key), for "this folder is named after a band".
  const bands = new Map<string, string>()
  for (const r of rows) if (r.artist_key && r.artist && r.artist_key !== VARIOUS_KEY && !r.band_missing && !bands.has(r.artist_key)) bands.set(r.artist_key, r.artist)
  // Folder → the bands of the concerts under it (one source at a time), for "this folder is named after a band".
  const folderBands = new Map<string, Map<string, Set<string>>>()
  for (const r of rows) {
    if (!r.artist_key || r.artist_key === VARIOUS_KEY || r.band_missing) continue
    const parts = r.rel_path.split("/").filter(Boolean)
    const bySource = folderBands.get(r.source_id) ?? new Map<string, Set<string>>()
    folderBands.set(r.source_id, bySource)
    for (let i = 1; i < parts.length; i++) {
      const folder = parts.slice(0, i).join("/")
      bySource.set(folder, (bySource.get(folder) ?? new Set()).add(r.artist_key))
    }
  }
  // Details the owner ignored get no suggestions.
  const ignores = ignoredDetails(db)
  return rows
    .map((r) => {
      const type = r.content_type
        ? null
        : (suggestType({ title: r.title, plot: r.plot, relPath: r.rel_path }) ??
          suggestClip({ video: r.media_type === "video", files: r.files, chaptered: r.chaptered, seconds: r.duration_seconds }))
      const artist = r.band_missing ? suggestArtist({ artist: r.artist, title: r.title, relPath: r.rel_path, bands, folderBands: folderBands.get(r.source_id) }) : null
      // The file (or folder) name and the folder holding it.
      const details = suggestDetails({ names: r.rel_path.split("/").reverse().slice(0, 2), title: r.title, plot: r.plot, date: r.date, venue: r.venue, city: r.city })
      // A documentary, movie or clip has no venue to fill in.
      const fill = type ? details.filter((s) => s.field !== "venue" && s.field !== "city") : details
      return { id: r.id, artist: r.artist, title: r.title, venue: r.venue, city: r.city, date: r.date, suggestions: [...(artist ? [artist] : []), ...(type ? [type] : []), ...fill.filter((s) => !ignores.get(r.id)?.has(s.field))] }
    })
    .filter((c) => c.suggestions.length > 0)
}

/** How many concerts have a suggestion for `field`. */
export function suggestionCount(list: ConcertSuggestions[], field: Suggestion["field"]): number {
  return list.filter((c) => c.suggestions.some((s) => s.field === field)).length
}

/** Concerts missing a venue that a suggestion fixes: a venue, or "documentary / movie" or "clip" (no venue needed). */
export function venueFixCount(list: ConcertSuggestions[]): number {
  return list.filter((c) => c.suggestions.some((s) => s.field === "venue") || (!c.venue && c.suggestions.some((s) => s.field === "type"))).length
}
