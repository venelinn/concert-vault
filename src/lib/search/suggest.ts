// Search suggestions for the top-bar search: bands and concerts, matched on what the box shows.
// The whole index ships as one small JSON file (/suggest.json) and is filtered in the browser, the
// same way in the Mac app and the published copy. Only names, titles, years, picture and sound, and
// links: never notes, paths or sources.

import { normalizeText } from "./normalize.ts"

export type SuggestEntry = {
  kind: "band" | "concert"
  /** Band name, or the show's title. */
  label: string
  /** Concert: "Band · 1998". Band: number of concerts. */
  artist: string | null
  year: string | null
  count: number | null
  /** Concert: its picture (4K · Full HD · HD · SD) and best sound ("atmos", "dtsx", "7.1", "5.1"), as its badges show them. */
  picture: SuggestPicture | null
  sound: SuggestSound | null
  href: string
  /** Normalized text the query is matched against. */
  text: string
}

export type SuggestPicture = "4K" | "Full HD" | "HD" | "SD"
export type SuggestSound = "atmos" | "dtsx" | "7.1" | "5.1"

export type SuggestSource = {
  bands: { name: string; slug: string; concerts: number }[]
  concerts: { label: string; artist: string | null; year: string | null; href: string; picture?: SuggestPicture | null; sound?: SuggestSound | null }[]
}

export function buildSuggestIndex({ bands, concerts }: SuggestSource): SuggestEntry[] {
  return [
    ...bands.map((b) => ({ kind: "band" as const, label: b.name, artist: null, year: null, count: b.concerts, picture: null, sound: null, href: `/artists/${b.slug}`, text: normalizeText(b.name) })),
    ...concerts.map((c) => ({
      kind: "concert" as const,
      label: c.label,
      artist: c.artist,
      year: c.year,
      count: null,
      picture: c.picture ?? null,
      sound: c.sound ?? null,
      href: c.href,
      text: normalizeText([c.artist, c.label, c.year].filter(Boolean).join(" ")),
    })),
  ]
}

/** 0: starts with the query · 1: a word starts with it · 2: contains it · null: no match. */
function rank(text: string, q: string): number | null {
  if (text.startsWith(q)) return 0
  if (text.includes(` ${q}`)) return 1
  return text.includes(q) ? 2 : null
}

/** Best matches: up to `bands` bands first, then up to `concerts` concerts. Every word must match. */
export function suggest(index: SuggestEntry[], query: string, limits = { bands: 4, concerts: 6 }): SuggestEntry[] {
  const words = normalizeText(query).split(" ").filter(Boolean)
  if (words.length === 0) return []
  const whole = words.join(" ")
  const scored: { entry: SuggestEntry; score: number }[] = []
  for (const entry of index) {
    if (!words.every((w) => entry.text.includes(w))) continue
    scored.push({ entry, score: rank(entry.text, whole) ?? 3 })
  }
  scored.sort((a, b) => a.score - b.score || a.entry.label.localeCompare(b.entry.label))
  const pick = (kind: SuggestEntry["kind"], n: number) => scored.filter((s) => s.entry.kind === kind).slice(0, n).map((s) => s.entry)
  return [...pick("band", limits.bands), ...pick("concert", limits.concerts)]
}
