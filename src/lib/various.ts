// Multi-artist events (festivals, tributes, galas, compilations). Modelled like MusicBrainz and Kodi:
// the artist is "Various Artists", the event name is the show, and who played is the performers
// list. "Various Artists" is never looked up online and never counts as a missing band.

import { normalizeText } from "./search/normalize.ts"

export const VARIOUS_ARTISTS = "Various Artists"
export const VARIOUS_KEY = normalizeText(VARIOUS_ARTISTS)

export const isVarious = (artist: string | null | undefined): boolean => Boolean(artist) && normalizeText(artist ?? "") === VARIOUS_KEY

/** Stored performers (JSON array) → clean, de-duplicated names. */
export function parsePerformers(value: string | string[] | null | undefined): string[] {
  let list: unknown = value
  if (typeof value === "string") {
    try {
      list = JSON.parse(value)
    } catch {
      return []
    }
  }
  if (!Array.isArray(list)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of list) {
    if (typeof raw !== "string") continue
    const name = raw.replace(/\s+/g, " ").trim().slice(0, 120)
    const key = normalizeText(name)
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push(name)
  }
  return out.slice(0, 60)
}

/** Names to try when looking a band up online: "Heaven and Hell" also as "Heaven & Hell", "ft." also
 *  as "featuring". Never just the first name ("Slash"): that's a different artist with its own bio.
 *  The name itself always comes first. */
export function bandNameVariants(name: string): string[] {
  const base = name.replace(/\s+/g, " ").trim()
  if (!base) return []
  const out = [base]
  const add = (v: string) => {
    const s = v.replace(/\s+/g, " ").trim()
    if (s && !out.some((o) => o.toLowerCase() === s.toLowerCase())) out.push(s)
  }
  add(base.replace(/\s+and\s+/gi, " & "))
  add(base.replace(/\s*&\s*/g, " and "))
  add(base.replace(/\b(?:ft|feat)\.?(?=\s)/gi, "featuring").replace(/\s*&\s*/g, " and "))
  return out
}
