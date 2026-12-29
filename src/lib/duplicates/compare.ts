// Comparing the copies in a duplicate group (Duplicates page): which copy is better at what, and the copy
// to suggest keeping. Pure, so the page and the tests share it.

import type { ConcertQuality } from "../scan/quality.ts"

export type CopyFacts = { id: string; quality: ConcertQuality | null; totalBytes: number; durationSeconds: number | null; status: "present" | "missing" }

export type Fact = "picture" | "sound" | "length" | "size"

/** Facts in the order they decide the suggestion: picture first, then sound, length, size. */
export const FACTS: Fact[] = ["picture", "sound", "length", "size"]

const RESOLUTION_RANK: Record<string, number> = { "4K": 4, "Full HD": 3, HD: 2, SD: 1 }
const CHANNEL_RANK: Record<string, number> = { "7.1": 4, "5.1": 3, Stereo: 2, Mono: 1 }

function score(c: CopyFacts, fact: Fact): number | null {
  const q = c.quality
  if (fact === "picture") return q?.resolution ? RESOLUTION_RANK[q.resolution] ?? null : null
  if (fact === "sound") {
    if (!q?.channels && !q?.lossless) return null
    return (q.channels ? CHANNEL_RANK[q.channels] ?? 0 : 0) + (q.atmos || q.dtsx ? 0.5 : 0) + (q.lossless ? 0.25 : 0)
  }
  if (fact === "length") return c.durationSeconds
  return c.totalBytes
}

/** Two values count as the same when close: re-encodes differ by seconds, and sizes by a few percent. */
function same(fact: Fact, a: number, b: number): boolean {
  if (fact === "length") return Math.abs(a - b) < 120
  if (fact === "size") return Math.abs(a - b) <= 0.05 * Math.max(a, b)
  return a === b
}

export type Comparison = {
  /** Per copy, the facts where it is the best of the group and the copies differ. */
  better: Map<string, Set<Fact>>
  /** The copy to suggest keeping, or null when the copies don't differ (nothing to tell apart). */
  suggested: string | null
}

export function compareCopies(copies: CopyFacts[]): Comparison {
  const better = new Map(copies.map((c) => [c.id, new Set<Fact>()]))
  for (const fact of FACTS) {
    const known = copies.map((c) => ({ id: c.id, v: score(c, fact) })).filter((x): x is { id: string; v: number } => x.v !== null)
    if (known.length < 2) continue
    const top = Math.max(...known.map((x) => x.v))
    const winners = known.filter((x) => same(fact, x.v, top))
    if (winners.length === known.length) continue
    for (const w of winners) better.get(w.id)!.add(fact)
  }
  const present = copies.filter((c) => c.status === "present")
  if (![...better.values()].some((s) => s.size > 0) || present.length === 0) return { better, suggested: null }
  // The first fact (in FACTS order) where one copy is better decides; a tie goes to the next fact.
  const ranked = [...present].sort((a, b) => {
    for (const fact of FACTS) {
      const d = Number(better.get(b.id)!.has(fact)) - Number(better.get(a.id)!.has(fact))
      if (d !== 0) return d
    }
    return 0
  })
  const first = ranked[0]
  const tie = ranked[1] && FACTS.every((f) => better.get(ranked[1].id)!.has(f) === better.get(first.id)!.has(f))
  return { better, suggested: tie ? null : first.id }
}

/** A file named as bonus material ("… (Bonus).mkv", "Extras/…", "Making of"): not part of the show. */
const EXTRA_NAME = /\b(bonus|extras?|making[ -]of|behind[ -]the[ -]scenes|featurettes?|interviews?|special[ -]features?|trailers?)\b/i

export type CopyFile = { relPath: string; bytes: number; durationSeconds: number | null }

export type ShowPart = { seconds: number | null; bytes: number; extras: { count: number; seconds: number; bytes: number } }

/**
 * A copy's show apart from its extras, so a folder with a bonus disc doesn't look "longer" than the
 * same concert as one file. `concertPath` is the concert's own path; only the part below it is read
 * for bonus names. With nothing but extras, every file counts as the show.
 */
export function showPart(concertPath: string, files: CopyFile[]): ShowPart {
  const below = (f: CopyFile) => (f.relPath.startsWith(`${concertPath}/`) ? f.relPath.slice(concertPath.length + 1) : f.relPath.split("/").pop() ?? f.relPath)
  const extras = files.filter((f) => EXTRA_NAME.test(below(f)))
  const show = extras.length === files.length ? files : files.filter((f) => !extras.includes(f))
  const kept = show === files ? [] : extras
  const sum = (list: CopyFile[], pick: (f: CopyFile) => number) => list.reduce((n, f) => n + pick(f), 0)
  const timed = show.filter((f) => f.durationSeconds)
  return {
    seconds: timed.length ? sum(timed, (f) => f.durationSeconds ?? 0) : null,
    bytes: sum(show, (f) => f.bytes),
    extras: { count: kept.length, seconds: sum(kept, (f) => f.durationSeconds ?? 0), bytes: sum(kept, (f) => f.bytes) },
  }
}
