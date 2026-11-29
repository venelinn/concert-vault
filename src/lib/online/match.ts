// Pure matching helpers for online results (FR-050). Unit-tested.

import { normalizeText } from "../search/normalize.ts"

const STOP = /\b(live|at|the|in|from|concert|official|blu-?ray|dvd|deluxe|edition|remastered|\d{4})\b/g

function words(value: string): string[] {
  return normalizeText(value).replace(/[^\p{L}\p{N}\s]/gu, " ").replace(STOP, " ").split(/\s+/).filter((w) => w.length > 1)
}

/** 0..1 similarity between a local title and a candidate title (word overlap, order-free). */
export function titleScore(local: string, candidate: string): number {
  const a = new Set(words(local))
  const b = new Set(words(candidate))
  if (a.size === 0 || b.size === 0) return 0
  let common = 0
  for (const w of a) if (b.has(w)) common++
  return common / Math.max(a.size, Math.min(b.size, a.size + 2))
}

export type MovieCandidate = { id: number; title: string; release_date?: string; poster_path?: string | null; overview?: string }

/**
 * Picks the TMDb result for a concert: the title must mostly match (≥ 0.6), the year (if both are
 * known) may differ by at most 1 — concert films are often released a year after the show — and,
 * when the artist is known, the artist must appear in the result's title or overview (otherwise
 * "Us + Them" matches the ballet "Them/Us").
 */
export function pickMovie(results: MovieCandidate[], query: { artist: string | null; title: string | null; year: number | null }): MovieCandidate | null {
  const wanted = [query.artist, query.title].filter(Boolean).join(" ")
  let best: { m: MovieCandidate; score: number } | null = null
  const artist = query.artist ? normalizeText(query.artist) : null
  for (const m of results) {
    if (!m.poster_path) continue
    if (artist && !normalizeText(`${m.title} ${m.overview ?? ""}`).includes(artist)) continue
    const score = Math.max(titleScore(query.title ?? wanted, m.title), titleScore(wanted, m.title))
    const year = m.release_date ? Number(m.release_date.slice(0, 4)) : null
    if (query.year && year && Math.abs(year - query.year) > 1) continue
    if (score >= 0.6 && (!best || score > best.score)) best = { m, score }
  }
  return best?.m ?? null
}
