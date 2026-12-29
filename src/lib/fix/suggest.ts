// Suggested details for concerts missing a date or venue ("What needs work" → Suggestions). Reads only
// what is already on the Mac: the file and folder names, the title and the stored description (plot).
// Nothing is saved here: the owner reviews each suggestion and accepts it as a normal correction.

import { isValidConcertDate, makeDate } from "../parse/date.ts"
import { normalizeText } from "../search/normalize.ts"
import { VARIOUS_ARTISTS, isVarious } from "../various.ts"
import { cityBeforeVenue, cleanCity, knownPlaceCity, liveInCity, namedCity, regionCity } from "./places.ts"

export type SuggestSource = "file" | "folder" | "title" | "venue" | "plot" | "length"

export type Suggestion = {
  field: "artist" | "type" | "date" | "venue" | "city"
  value: string
  source: SuggestSource
  /** The words it came from, shown so the owner can judge it. */
  evidence: string
  /** A city taken from a well-known venue or festival (the surest kind of city suggestion). */
  known?: boolean
}

export type SuggestInput = {
  /** File or folder names, innermost first (local only; never leaves the Mac). */
  names: string[]
  title: string | null
  plot: string | null
  date: string | null
  venue: string | null
  city: string | null
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"]
const MONTH = `(${MONTHS.join("|")}|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\\.?`
const monthNumber = (word: string) => MONTHS.findIndex((m) => m.startsWith(word.toLowerCase().replace(".", "").slice(0, 3))) + 1
const ORD = "(\\d{1,2})(?:st|nd|rd|th)?"

/** Two-digit years: up to this year is 20xx, otherwise 19xx. */
function fullYear(yy: number, now: number): number {
  return yy + 2000 <= now ? yy + 2000 : yy + 1900
}

type Found = { value: string; evidence: string }

/** The most precise date in a piece of text, or null. */
export function findDate(text: string, now = new Date().getUTCFullYear()): Found | null {
  const inRange = (y: number) => y >= 1950 && y <= now
  const pick = (value: string | null, evidence: string): Found | null => (value && isValidConcertDate(value) && inRange(Number(value.slice(0, 4))) ? { value, evidence: evidence.trim() } : null)
  let m: RegExpExecArray | null

  // 2005-10-25, 2005.10.25
  if ((m = /\b(\d{4})[-./](\d{1,2})[-./](\d{1,2})\b/.exec(text))) {
    const found = pick(makeDate(Number(m[1]), Number(m[2]), Number(m[3])), m[0])
    if (found) return found
  }
  // October 25th 2005 · October 25, 2005 · December 12th of 2010
  if ((m = new RegExp(`\\b${MONTH}\\s+${ORD},?\\s+(?:of\\s+)?(\\d{4})\\b`, "i").exec(text))) {
    const found = pick(makeDate(Number(m[3]), monthNumber(m[1]), Number(m[2])), m[0])
    if (found) return found
  }
  // 25 October 2005 · 25th of October, 2005
  if ((m = new RegExp(`\\b${ORD}\\s+(?:of\\s+)?${MONTH},?\\s+(\\d{4})\\b`, "i").exec(text))) {
    const found = pick(makeDate(Number(m[3]), monthNumber(m[2]), Number(m[1])), m[0])
    if (found) return found
  }
  // 17-06-97 · 07-22-09 · 25.04.15 · 8-14-2012: the side above 12 is the day; "." means day first.
  if ((m = /(?<![\d.])(\d{1,2})([-./])(\d{1,2})\2(\d{4}|\d{2})(?![\d.])/.exec(text))) {
    const a = Number(m[1])
    const b = Number(m[3])
    const year = m[4].length === 2 ? fullYear(Number(m[4]), now) : Number(m[4])
    const dayFirst = a > 12 || (b <= 12 && m[2] === ".")
    const monthFirst = b > 12
    if (dayFirst || monthFirst) {
      const found = pick(dayFirst ? makeDate(year, b, a) : makeDate(year, a, b), m[0])
      if (found) return found
    }
    const found = pick(makeDate(year), m[0])
    if (found) return found
  }
  // July 2012 · November 1999
  if ((m = new RegExp(`\\b${MONTH},?\\s+(\\d{4})\\b`, "i").exec(text))) {
    const found = pick(makeDate(Number(m[2]), monthNumber(m[1])), m[0])
    if (found) return found
  }
  // A year on its own: 2009 · (BDRip 2009) · [2017]
  if ((m = /(?<![\d-])(19[5-9]\d|20\d\d)(?![\d-])/.exec(text))) {
    const found = pick(m[1], m[0])
    if (found) return found
  }
  // Live at Ritz '88
  if ((m = /['’](\d{2})(?!\d)/.exec(text))) {
    const found = pick(String(fullYear(Number(m[1]), now)), m[0])
    if (found) return found
  }
  return null
}

const PRECISION = (value: string) => value.length

/** Sentences of a description that talk about the show itself, not an album, a release or a band's history. */
function showSentences(plot: string): string[] {
  return plot
    .split(/(?<=[.!?])\s+|\n+/)
    .filter((s) => /\b(record|film|perform|concert|live|show|appearance|tour|gig|captured|took place|night)/i.test(s))
    .filter((s) => !/\b(releas|formed|formation|founded|born|died|anniversary of)/i.test(s))
    // An album's year is not the show's, unless the sentence says the show was recorded or filmed.
    .filter((s) => !/\balbum\b/i.test(s) || /\b(recorded|filmed|performed|captured|took place)\b/i.test(s))
}

/**
 * Sentences of a description that say where the show was. Unlike dates, an album or anniversary in the
 * sentence doesn't matter ("…celebrate the 20th anniversary of their album… at the Fox Theater in Pomona").
 * A description of the wrong film has none of these words, so its places don't count.
 */
function citySentences(plot: string): string[] {
  return plot
    .split(/(?<=[.!?])\s+|\n+|\^M/)
    .filter((s) => /\b(record|film|perform|concert|live|show|appearance|tour|gig|captured|took place|night|evening|gala|festival|taped|stage|crowd|audience|venue|unplugged|studio|plays?|played)/i.test(s))
}

const VENUE_WORDS =
  "Theatre|Theater|Hall|Arena|Garden|Gardens|Stadium|Center|Centre|Club|Opera House|Apollo|Paradiso|Palladium|Forum|Amphitheatre|Amphitheater|Bowl|Dome|Ballroom|Academy|Cafe|Café|Palace|Park|Square|Maximus|Coliseum|Colosseum|Pavilion|Auditorium|Ritz|Metropolis|Studios?"
const NAME = "(?:[A-Z][\\w'’&.-]*|of|the|de|du|la|le|and|&)"
const CAP_RUN = `${NAME}(?:\\s+${NAME})*`

function cleanVenue(raw: string): string {
  return raw
    .replace(/^(the)\s+/i, "")
    .replace(/\s+(of|the|and|&|de|in)$/i, "")
    .replace(/[,.;:]+$/, "")
    .trim()
}

/** "the Hammersmith Apollo in London" · "London's Royal Albert Hall" · "Wells Fargo Center, Philadelphia".
 *  `loose` (names and titles): "Live at Paradiso" counts without a venue word; descriptions need one. */
export function findVenue(text: string, loose = false): { venue: string; city: string | null; evidence: string } | null {
  const hasVenueWord = (v: string) => new RegExp(`\\b(${VENUE_WORDS})\\b`, "i").test(v)
  let m: RegExpExecArray | null
  // City's Venue: "at London's Royal Albert Hall", "Rome's historic Circus Maximus"
  if ((m = new RegExp(`\\b([A-Z][\\w-]+)['’]s\\s+(?:historic\\s+|legendary\\s+|famous\\s+|iconic\\s+)?(${CAP_RUN})`).exec(text))) {
    const venue = cleanVenue(m[2])
    if (new RegExp(`\\b(${VENUE_WORDS})\\b`).test(venue)) return { venue, city: m[1], evidence: m[0] }
  }
  // at (the) Venue (in City | , City)
  const at = new RegExp(`\\b(?:[Ll]ive\\s+)?(?:[Aa]t|[Ff]rom)\\s+((?:[Tt]he\\s+)?${CAP_RUN}(?:\\s+(?:theatre|theater|hall|arena|club))?)(?:\\s+in\\s+([A-Z][\\w-]+(?:\\s+[A-Z][\\w-]+)?)|,\\s+([A-Z][\\w-]+(?:\\s+[A-Z][\\w-]+)?))?`, "g")
  while ((m = at.exec(text))) {
    const venue = cleanVenue(m[1])
    if (!venue || venue.split(" ").length > 6 || /['’]s\b/.test(venue)) continue
    // Without a venue word only "Live at X" in a name or title counts ("Live at Paradiso").
    if (!hasVenueWord(venue) && !(loose && /^live\s+at\b/i.test(m[0]))) continue
    return { venue, city: m[2] ?? m[3] ?? null, evidence: m[0] }
  }
  // Venue, City (a title that is just a place): "Palace Theatre, Melbourne"
  if ((m = new RegExp(`^(${CAP_RUN}\\s+(?:${VENUE_WORDS}))\\s*,\\s*([A-Z][\\w-]+(?:\\s+[A-Z][\\w-]+)?)$`).exec(text.trim()))) {
    return { venue: cleanVenue(m[1]), city: m[2], evidence: m[0] }
  }
  return null
}

/** Strips release noise from file names: extension, dots as spaces, rip tags. */
function cleanName(name: string): string {
  return name
    .replace(/\.(mkv|mp4|m4v|avi|mov|ts|iso|flac|mp3|wav)$/i, "")
    .replace(/\b(1080p|720p|480p|2160p|x264|x265|h264|hevc|hdtv|bdrip|bluray|dvdrip|web-?dl|aac|ac3|dts)\b/gi, " ")
    .replace(/[._]+/g, " ")
}

/** What could fill this concert's missing date, venue and city, best source first. */
export function suggestDetails(input: SuggestInput, now = new Date().getUTCFullYear()): Suggestion[] {
  const out: Suggestion[] = []
  const texts: { source: SuggestSource; text: string }[] = [
    ...input.names.map((n) => ({ source: "file" as const, text: cleanName(n) })),
    ...(input.title ? [{ source: "title" as const, text: input.title }] : []),
    ...(input.plot ? showSentences(input.plot).map((s) => ({ source: "plot" as const, text: s })) : []),
  ]

  if (!input.date) {
    // The most precise date wins; on a tie, the earlier source (file before title before description).
    let best: Suggestion | null = null
    for (const { source, text } of texts) {
      const found = findDate(text, now)
      if (found && (!best || PRECISION(found.value) > PRECISION(best.value))) best = { field: "date", value: found.value, source, evidence: found.evidence }
    }
    if (best) out.push(best)
  }

  if (!input.venue) {
    for (const { source, text } of texts) {
      const found = findVenue(text, source !== "plot")
      if (!found) continue
      out.push({ field: "venue", value: found.venue, source, evidence: found.evidence })
      const city = found.city ? cleanCity(found.city, text) : null
      if (!input.city && city) out.push({ field: "city", value: city, source, evidence: found.evidence })
      break
    }
  }

  // A city is looked for even when the venue is set (the venue is often the show's title).
  if (!input.city && !out.some((s) => s.field === "city")) {
    // The show's own name first (it names the right edition: "Rock in Rio Madrid"), then the file names.
    const own = [...(input.venue && input.venue !== input.title ? [{ source: "venue" as const, text: input.venue }] : []), ...texts.filter((t) => t.source === "title")]
    const names = texts.filter((t) => t.source !== "title" && t.source !== "plot")
    const plot = input.plot ? citySentences(input.plot).map((s) => ({ source: "plot" as const, text: s })) : []
    const city = suggestCity([...own, ...names, ...plot])
    if (city) out.push(city)
  }
  return out
}

/** The city one piece of text names: a well-known venue first, then a named city, then "at Venue, City". */
function cityIn(text: string, loose: boolean): { city: string; evidence: string; known: boolean } | null {
  const known = knownPlaceCity(text)
  if (known) return { ...known, known: true }
  const named = namedCity(text) ?? cityBeforeVenue(text) ?? regionCity(text) ?? (loose ? liveInCity(text) : null)
  if (named) return { ...named, known: false }
  const found = findVenue(text, loose)
  const city = found?.city ? cleanCity(found.city, text) : null
  return city && found ? { city, evidence: found.evidence, known: false } : null
}

/**
 * The concert's city from its venue, title and names, in that order; the description only when all
 * its sentences about the show agree on one city (a tour film names many).
 */
function suggestCity(texts: { source: SuggestSource; text: string }[]): Suggestion | null {
  for (const { source, text } of texts.filter((t) => t.source !== "plot")) {
    const found = cityIn(text, true)
    if (found) return { field: "city", value: found.city, source, evidence: found.evidence, ...(found.known ? { known: true } : {}) }
  }
  const fromPlot = texts.filter((t) => t.source === "plot").map((t) => cityIn(t.text, false)).filter((f) => f !== null)
  const cities = new Set(fromPlot.map((f) => f.city))
  if (cities.size !== 1) return null
  const found = fromPlot[0]
  return { field: "city", value: found.city, source: "plot", evidence: found.evidence, ...(found.known ? { known: true } : {}) }
}

// ---------- Artist: multi-artist events and bands named by their folder ----------

/** Words that mark a show with many artists. "Tribute to X" is a tribute band, not an event. */
const EVENT =
  /\b(festival|fest|tribute(?!\s+to\b)(?:\s+concert)?|hall of fame|induction ceremony|gala|super ?jam|jam night|benefit concert|awards|concert for|best of|greatest night|guitar wars|sonisphere|rock am ring|rock in rio|jazzopen|wacken|glastonbury|woodstock|live aid|live 8)\b/i

export type ArtistInput = {
  artist: string | null
  title: string | null
  /** The concert's path inside its source, folders first ("Def Leppard/Hits Vegas…/file.mkv"). */
  relPath: string
  /** Bands already in the catalog by artist key → name (the concert's own band left out). */
  bands: Map<string, string>
  /** Folder path → the bands (artist keys) of the concerts under it, so a mixed folder names no band. */
  folderBands?: Map<string, Set<string>>
}

const words = (s: string) => s.replace(/[._]+/g, " ").replace(/\s+/g, " ").trim()

/** A better artist for a concert whose band couldn't be found online, or null. */
export function suggestArtist(input: ArtistInput): Suggestion | null {
  if (isVarious(input.artist)) return null
  const segments = input.relPath.split("/").filter(Boolean)
  const name = segments.at(-1) ?? ""
  const own = normalizeText(input.artist ?? "")
  const known = (text: string) => {
    const band = input.bands.get(normalizeText(text))
    return band && normalizeText(band) !== own ? band : null
  }

  // "Metallica: Live at Sonisphere": the title names a band already in the catalog.
  const lead = input.title ? /^(.+?)\s*(?::|\s[-–—])\s/.exec(input.title)?.[1] : null
  const titled = lead ? known(lead) : null
  if (titled) return { field: "artist", value: titled, source: "title", evidence: input.title ?? "" }

  // The artist text is the event itself ("Sonisphere", "Taylor Hawkins Tribute Concert"). Only the
  // artist counts: a band's set at a festival keeps its band.
  const eventText = input.artist ?? input.title
  if (eventText && EVENT.test(eventText)) return { field: "artist", value: VARIOUS_ARTISTS, source: input.artist ? "file" : "title", evidence: eventText }
  if ([input.title, input.artist, name].some((t) => t && /\btribute\s+to\b/i.test(t))) return null

  // A folder named after a band already in the catalog: "Def Leppard/Hits Vegas…", "Whitesnake/…". Not
  // when another band lives in it too ("TOTO/" also holding Steve Lukather's own shows): then it's a
  // folder of related artists, and this concert may be any of them.
  for (let i = segments.length - 2; i >= 0; i--) {
    const folder = segments[i]
    const inside = input.folderBands?.get(segments.slice(0, i + 1).join("/"))
    for (const candidate of [words(folder), words(folder).split(/\s+[-–—]\s+/)[0]]) {
      const band = known(candidate)
      if (!band) continue
      if (inside && [...inside].some((k) => k !== normalizeText(band))) break
      return { field: "artist", value: band, source: "folder", evidence: folder }
    }
  }
  // The artist is really "Band-Show": "Queen-Hungarian.Rhapsody-Live.In.Budapest", "Damn Yankees-Uprising Live".
  // Not a hyphen inside a name ("Ku-Ku Band"): the band part must end in a word of 3+ letters.
  const raw = input.artist ? words(input.artist) : ""
  const head = /^(.+?)\s*[-–—]\s*\S/.exec(raw)?.[1]?.trim()
  const lastWord = head?.split(" ").at(-1) ?? ""
  if (head && head.split(" ").length <= 4 && lastWord.length >= 3 && normalizeText(head) !== own) {
    return { field: "artist", value: known(head) ?? head, source: "file", evidence: input.artist ?? raw }
  }
  return null
}

// ---------- Type: documentaries and movies ----------

/** Words that mark a documentary or movie rather than a concert recording. */
const FILM = /\b(documentar(?:y|ies)|rockumentary|biopic|road movie|true story|the story of|behind the scenes|the movie)\b/i

const FILM_CLEAR = /\b(this documentary|documentary film|an? documentary (?:that|about|which|of)|road movie|rockumentary|biopic)\b/i
/** A documentary that comes with a concert release, as an extra. */
const BONUS = /\b(also|features?|contains|includes|bonus|extras?|packaged|alongside)\b/i
const LIVE = /\b(concerts?|performances?)\b/i
/** A numbered list item ("2. Suckerpunch"): three or more mean the description lists tracks or extras. */
const LIST_ITEM = /(?:^|\s)\d{1,2}\.\s+\S/g

/** A single video shorter than this, with no chapters, is most likely one song. */
const CLIP_SECONDS = 10 * 60

/** "clip" for one short video without chapters (a song, a music video), else null. The evidence is its length. */
export function suggestClip(input: { video: boolean; files: number; chaptered: number; seconds: number | null }): Suggestion | null {
  if (!input.video || input.files !== 1 || input.chaptered > 0 || input.seconds === null || input.seconds >= CLIP_SECONDS) return null
  const total = Math.round(input.seconds)
  return { field: "type", value: "clip", source: "length", evidence: `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}` }
}

/** "film" when the title, file name or description reads like a documentary or movie, else null. */
export function suggestType(input: { title: string | null; plot: string | null; relPath: string }): Suggestion | null {
  const name = words(input.relPath.split("/").filter(Boolean).at(-1) ?? "")
  const texts: { source: SuggestSource; text: string }[] = [
    ...(input.title ? [{ source: "title" as const, text: input.title }] : []),
    { source: "file" as const, text: name },
    // The sentence that says so, from the description.
    ...(input.plot ? input.plot.split(/(?<=[.!?])\s+/).map((text) => ({ source: "plot" as const, text })) : []),
  ]
  // A description listing tracks or disc extras ("1. … A Decade of Delain documentary 2. …") is a release
  // with a documentary on it; only a clear phrase counts there.
  const listed = (input.plot?.match(LIST_ITEM)?.length ?? 0) >= 3
  for (const { source, text } of texts) {
    if (!FILM.test(text)) continue
    if (source === "plot" && listed && !FILM_CLEAR.test(text)) continue
    // In a description, a passing "documentary" is often a bonus on a concert release ("also features a
    // documentary", "concert DVD & TV documentary"); only a clear phrase counts there.
    if (source === "plot" && (BONUS.test(text) || (!FILM_CLEAR.test(text) && LIVE.test(text)))) continue
    return { field: "type", value: "film", source, evidence: text.trim() }
  }
  return null
}
