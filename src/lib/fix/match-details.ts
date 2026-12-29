// Details that come with a concert picked in "Fix details & artwork" → Concert poster (TMDb or
// MusicBrainz): the date, venue and city, filled in only where the concert has none yet.
//
// The release year is not the concert's date (Queen Rock Montreal: filmed 1981, released 2007), so the
// date the text names wins ("filmed in May 2005"); the release year is the last resort and is reported
// as such. A date the owner set is never replaced, only made more precise when the years agree
// (2005 → 2005-05). Each value is saved as an ordinary correction, so it can be reverted.

import { isValidConcertDate } from "../parse/date.ts"
import { suggestDetails } from "./suggest.ts"

export type MatchText = {
  title: string | null
  overview: string | null
  /** TMDb's tagline ("Nippon Budokan in Tokyo, Japan in May 2005"). */
  tagline: string | null
  /** "YYYY-MM-DD" or "YYYY", the film's or release's first release. */
  released: string | null
}

export type Current = { date: string | null; venue: string | null; city: string | null }

export type FilledDetail = { field: "date" | "venue" | "city"; value: string; from: "text" | "release" }

export function detailsFromMatch(match: MatchText, current: Current, now = new Date().getUTCFullYear()): FilledDetail[] {
  const out: FilledDetail[] = []
  // The tagline is a short line, not a sentence about the show: it is read like a name.
  const found = suggestDetails(
    { names: match.tagline ? [match.tagline] : [], title: match.title, plot: match.overview, date: null, venue: current.venue, city: current.city },
    now,
  )

  const textDate = found.find((s) => s.field === "date")?.value ?? null
  const releaseYear = /^\d{4}/.exec(match.released ?? "")?.[0] ?? null
  if (!current.date) {
    if (textDate && isValidConcertDate(textDate)) out.push({ field: "date", value: textDate, from: "text" })
    else if (releaseYear && isValidConcertDate(releaseYear) && Number(releaseYear) <= now) out.push({ field: "date", value: releaseYear, from: "release" })
  } else if (textDate && isValidConcertDate(textDate) && textDate.length > current.date.length && textDate.startsWith(current.date)) {
    out.push({ field: "date", value: textDate, from: "text" })
  }

  for (const field of ["venue", "city"] as const) {
    const s = found.find((x) => x.field === field)
    if (s && !current[field]) out.push({ field, value: s.value, from: "text" })
  }
  return out
}
