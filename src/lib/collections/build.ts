// Collections (spec 012 FR-003): pure over catalog rows, so it's unit-tested without a database.

import { CONCERT_KEYWORDS, DOCUMENTARY_KEYWORDS, FESTIVALS, hasPhrase, MIN_CONCERTS, SERIES, STARTERS, tidy, VENUES, type Category, type PlaceDef, type SeriesDef } from "./definitions.ts"

export type CollectionConcert = {
  id: string
  artist: string | null
  title: string | null
  /** The folder or file name, as a hint for series (never shown). */
  name: string | null
  venue: string | null
  date: string | null
  /** "film" = documentary or movie; "clip"; null = concert. */
  contentType: string | null
  /** The source (folder) it was found in. */
  sourceId?: string
}

/** A source folder, offered as a collection of everything in it. */
export type FolderSource = { id: string; name: string }

/** TMDb details by TMDb id (FR-002), lower-cased. */
export type Facts = { genres: string[]; keywords: string[]; companies: string[] }

export type Collection = {
  id: string
  category: Category
  name: string
  /** Oldest show first, or the owner's order (FR-008). */
  concertIds: string[]
  shown: boolean
  /** The owner put it in their own order. */
  ordered: boolean
}

/**
 * The owner's order (FR-008): the members they placed keep their places, new ones follow oldest first,
 * and ones that left the collection drop out.
 */
export function applyOrder(byDate: string[], saved: string[] | undefined): string[] {
  if (!saved) return byDate
  const members = new Set(byDate)
  const placed = saved.filter((id) => members.has(id))
  const kept = new Set(placed)
  return [...placed, ...byDate.filter((id) => !kept.has(id))]
}

export type SeriesReason = { kind: "name"; phrase: string } | { kind: "keyword"; value: string } | { kind: "studio"; value: string }

export type SeriesSuggestion = { concertId: string; series: string; reasons: SeriesReason[] }

const textOf = (c: CollectionConcert) => tidy([c.title, c.name].filter(Boolean).join(" "))
const placeText = (c: CollectionConcert) => tidy([c.venue, c.title, c.name].filter(Boolean).join(" "))

/** Why a concert may belong to a series; empty when nothing points to it. */
export function seriesReasons(def: SeriesDef, c: CollectionConcert, facts: Facts | undefined): SeriesReason[] {
  const text = textOf(c)
  const ruledOut = (def.not ?? []).some((p) => hasPhrase(text, p))
  const phrase = ruledOut ? undefined : def.phrases.find((p) => hasPhrase(text, p))
  const reasons: SeriesReason[] = phrase ? [{ kind: "name", phrase }] : []
  for (const k of def.keywords ?? []) if (facts?.keywords.includes(k)) reasons.push({ kind: "keyword", value: k })
  // A studio backs up a name or keyword (MTV made more than Unplugged), unless it makes only this series.
  if (reasons.length > 0 || def.studioAlone) for (const s of def.studios ?? []) if (facts?.companies.includes(s)) reasons.push({ kind: "studio", value: s })
  return reasons
}

/** Series suggestions not yet answered (`decided`: "concertId|series" the owner said yes or no to). */
export function suggestSeries(concerts: CollectionConcert[], facts: Map<string, Facts>, matchIds: Map<string, string>, decided: Set<string>): SeriesSuggestion[] {
  const out: SeriesSuggestion[] = []
  for (const c of concerts) {
    const f = matchIds.has(c.id) ? facts.get(matchIds.get(c.id) as string) : undefined
    for (const def of SERIES) {
      if (decided.has(`${c.id}|${def.slug}`)) continue
      const reasons = seriesReasons(def, c, f)
      if (reasons.length > 0) out.push({ concertId: c.id, series: def.slug, reasons })
    }
  }
  return out
}

/** The answer key for a Documentary suggestion, kept with the series answers. */
export const DOCUMENTARY = "documentary"

/** Concerts TMDb calls a documentary (genre and keywords) that are still typed Concert and haven't been answered. */
export function suggestDocumentaries(concerts: CollectionConcert[], facts: Map<string, Facts>, matchIds: Map<string, string>, decided: Set<string>): string[] {
  return concerts
    .filter((c) => c.contentType === null && !decided.has(`${c.id}|${DOCUMENTARY}`))
    .filter((c) => {
      const id = matchIds.get(c.id)
      const f = id ? facts.get(id) : undefined
      return Boolean(f?.genres.includes("documentary") && f.keywords.some((k) => DOCUMENTARY_KEYWORDS.includes(k)) && !f.keywords.some((k) => CONCERT_KEYWORDS.includes(k)))
    })
    .map((c) => c.id)
}

function byDate(concerts: CollectionConcert[]): string[] {
  return [...concerts]
    .sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999") || (a.artist ?? "").localeCompare(b.artist ?? ""))
    .map((c) => c.id)
}

function places(defs: PlaceDef[], category: Category, concerts: CollectionConcert[]) {
  return defs.map((d) => ({ id: `${category}-${d.slug}`, category, name: d.name, members: concerts.filter((c) => d.phrases.some((p) => hasPhrase(placeText(c), p))) }))
}

/**
 * Every collection the library has enough concerts for, in display order (documentary, folders, series,
 * festivals, venues, decades). `seriesYes`: concert id → series slugs the owner said yes to.
 * `choices`: the owner's ticks (FR-004); no tick = shown only for the starters.
 * `folders`: the sources, each a collection of everything found in it (`folder-<source id>`).
 * `orders`: the owner's order by collection id (FR-008).
 */
export function buildCollections(concerts: CollectionConcert[], seriesYes: Map<string, string[]>, choices: Map<string, boolean>, folders: FolderSource[] = [], orders: Map<string, string[]> = new Map()): Collection[] {
  const groups: { id: string; category: Category; name: string; members: CollectionConcert[] }[] = [
    { id: "documentary", category: "documentary", name: "Documentaries", members: concerts.filter((c) => c.contentType === "film") },
    ...folders.map((f) => ({ id: `folder-${f.id}`, category: "folder" as const, name: f.name, members: concerts.filter((c) => c.sourceId === f.id) })),
    ...SERIES.map((d) => ({ id: `series-${d.slug}`, category: "series" as const, name: d.name, members: concerts.filter((c) => seriesYes.get(c.id)?.includes(d.slug)) })),
    ...places(FESTIVALS, "festival", concerts),
    ...places(VENUES, "venue", concerts),
  ]
  const decades = new Map<string, CollectionConcert[]>()
  for (const c of concerts) {
    const year = /^(\d{3})\d/.exec(c.date ?? "")?.[1]
    if (!year) continue
    const key = `${year}0s`
    decades.set(key, [...(decades.get(key) ?? []), c])
  }
  for (const [d, members] of [...decades].sort(([a], [b]) => a.localeCompare(b))) groups.push({ id: `decade-${d}`, category: "decade", name: `The ${d}`, members })

  return groups
    .filter((g) => g.members.length >= MIN_CONCERTS)
    .map((g) => ({ id: g.id, category: g.category, name: g.name, concertIds: applyOrder(byDate(g.members), orders.get(g.id)), shown: choices.get(g.id) ?? STARTERS.includes(g.id), ordered: orders.has(g.id) }))
}
