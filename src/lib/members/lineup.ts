// Who was in the band on a concert's date, and the band page's current / former split (spec 017 research M7).
// Pure: no database, no Next.js, so `node --test` runs it directly.

/** One stretch of time in the band; dates are "YYYY", "YYYY-MM" or "YYYY-MM-DD", either may be missing. */
export type Span = { begin: string | null; end: string | null; ended: boolean }

export type MemberFacts = { name: string; founder: boolean; spans: Span[] }

export type Lineup<T> = { kind: "lineup" | "current"; members: T[] } | { kind: "none" }

/** Most members a row shows (FR-010). */
export const ROW_LIMIT = 12

const DATE = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/

/** A date at its own precision as the days it covers: "1995" → 1995-01-01…1995-12-31. */
function range(date: string | null): { start: string; end: string } | null {
  const m = date ? DATE.exec(date) : null
  if (!m) return null
  const [, y, mo, d] = m
  if (d) return { start: `${y}-${mo}-${d}`, end: `${y}-${mo}-${d}` }
  if (mo) return { start: `${y}-${mo}-01`, end: `${y}-${mo}-31` }
  return { start: `${y}-01-01`, end: `${y}-12-31` }
}

/** Generous at both edges: a span counts when it overlaps any day the concert's date may mean. */
function inSpan(span: Span, concert: { start: string; end: string }): boolean {
  const begin = range(span.begin)
  if (begin && begin.start > concert.end) return false
  if (span.end === null) return !span.ended // ended with no end date: can't be placed in time
  const end = range(span.end)
  return !end || end.end >= concert.start
}

export function isCurrent(m: MemberFacts): boolean {
  return m.spans.some((s) => s.end === null && !s.ended)
}

const firstBegin = (m: MemberFacts) => m.spans.map((s) => range(s.begin)?.start).filter((d): d is string => !!d).sort()[0] ?? "9999"

/** Founders first, then by when they joined, then by name (FR-008). */
export function sortMembers<T extends MemberFacts>(members: T[]): T[] {
  return [...members].sort(
    (a, b) => Number(b.founder) - Number(a.founder) || firstBegin(a).localeCompare(firstBegin(b)) || a.name.localeCompare(b.name),
  )
}

/**
 * The members to show for a concert (FR-007): those in the band on its date; with no date (or no dated
 * memberships) the current members. `none` when that leaves nobody (a split band, a date nobody matches).
 */
export function lineupFor<T extends MemberFacts>(members: T[], concertDate: string | null): Lineup<T> {
  const date = range(concertDate)
  const dated = members.some((m) => m.spans.some((s) => s.begin !== null))
  const picked = date && dated ? members.filter((m) => m.spans.some((s) => inSpan(s, date))) : members.filter(isCurrent)
  if (picked.length === 0) return { kind: "none" }
  return { kind: date && dated ? "lineup" : "current", members: sortMembers(picked) }
}

/** The band page (FR-008): current members, then former members, each in display order. */
export function bandMembers<T extends MemberFacts>(members: T[]): { current: T[]; former: T[] } {
  const sorted = sortMembers(members)
  return { current: sorted.filter(isCurrent), former: sorted.filter((m) => !isCurrent(m)) }
}

/** "1982–1995", "1980–1995, 2005–"; an unknown year is "?". */
export function yearsText(spans: Span[]): string {
  return spans
    .map((s) => `${s.begin?.slice(0, 4) ?? "?"}–${s.end?.slice(0, 4) ?? (s.ended ? "?" : "")}`)
    .join(", ")
}

/** The first ROW_LIMIT items and how many are left out ("and N more"). */
export function limitRow<T>(list: T[]): { list: T[]; more: number } {
  return { list: list.slice(0, ROW_LIMIT), more: Math.max(0, list.length - ROW_LIMIT) }
}

/** "Dave Gahan" → "DG", "Martin L. Gore" → "MG", "Slash" → "S". */
export function initialsOf(name: string): string {
  const words = name.split(/\s+/).filter((w) => /\p{L}/u.test(w))
  const pick = words.length > 1 ? [words[0], words[words.length - 1]] : words
  return pick.map((w) => [...w.replace(/^\P{L}+/u, "")][0]?.toUpperCase() ?? "").join("")
}

/** A stable tone 1–6 for a name (the initials circle's tint, styles/_motion.scss `tone-modifiers`). */
export function toneOf(name: string): number {
  let h = 0
  for (const c of name) h = (Math.imul(31, h) + c.codePointAt(0)!) | 0
  return ((h >>> 0) % 6) + 1
}
