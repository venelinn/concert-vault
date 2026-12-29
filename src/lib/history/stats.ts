// Watching stats (spec 007 FR-008, FR-009, research R11): what the TVs' viewings add up to. Weeks
// (Monday first) and months are in the Mac's local time zone; viewings dated more than a day in the
// future (a TV with a wrong clock) are left out.
import type { Db } from "../db/connection.ts"
import { stmt } from "../db/statements.ts"

export type Top = { key: string; label: string; detail: string | null; concertId: string | null; artistKey: string | null; viewings: number; seconds: number }
export type Bucket = { key: string; start: Date; seconds: number }
export type Unfinished = { concertId: string; artist: string | null; title: string | null; date: string | null; share: number | null; at: string }

export type WatchingStats = {
  viewings: number
  seconds: number
  concerts: number
  weeks: Bucket[]
  months: Bucket[]
  topArtists: Top[]
  topConcerts: Top[]
  topSongs: Top[]
  unfinished: Unfinished[]
  seen: number
  catalog: number
  years: number[]
}

export type YearSummary = {
  year: number
  viewings: number
  seconds: number
  concerts: number
  topArtists: Top[]
  topSongs: Top[]
  decade: { label: string; seconds: number } | null
  longest: { concertId: string; artist: string | null; title: string | null; date: string | null; seconds: number; at: string } | null
}

type Row = {
  id: string
  concert_id: string
  artist: string | null
  title: string | null
  concert_date: string | null
  started_at: string
  ended_at: string
  played_seconds: number
  furthest_seconds: number
  duration_seconds: number | null
  finished: number
  artist_key: string | null
  in_catalog: number
}

const DAY = 86_400_000

function sessions(db: Db, now: Date, from?: string, to?: string): Row[] {
  const limit = new Date(now.getTime() + DAY).toISOString()
  const where = ["ws.started_at <= ?"]
  const args: string[] = [limit]
  if (from) {
    where.push("ws.started_at >= ?")
    args.push(from)
  }
  if (to) {
    where.push("ws.started_at < ?")
    args.push(to)
  }
  // The concert's current label wins when it is still in the catalog (the owner may have fixed it).
  return stmt(
    db,
    `SELECT ws.id, ws.concert_id, COALESCE(c.artist_override, c.scanned_artist, ws.artist) AS artist,
            COALESCE(NULLIF(TRIM(c.venue_override), ''), c.title, ws.title) AS title,
            COALESCE(c.date_override, c.scanned_date, ws.concert_date) AS concert_date,
            ws.started_at, ws.ended_at, ws.played_seconds, ws.furthest_seconds, ws.duration_seconds, ws.finished,
            c.artist_key, (c.id IS NOT NULL) AS in_catalog
     FROM watch_session ws LEFT JOIN concert c ON c.id = ws.concert_id
     -- Spec 018: watching home videos isn't concert watching.
     WHERE c.content_type IS NOT 'home' AND ${where.join(" AND ")}
     ORDER BY ws.started_at`,
  ).all(...args) as Row[]
}

/** Monday 00:00 local time of the week holding [d]. */
export function weekStart(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7))
  return x
}

const pad = (n: number) => String(n).padStart(2, "0")
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** The last [count] weeks (oldest first) with the seconds watched in each. */
export function weekBuckets(rows: Pick<Row, "started_at" | "played_seconds">[], now: Date, count = 12): Bucket[] {
  const first = weekStart(now)
  first.setDate(first.getDate() - 7 * (count - 1))
  const buckets: Bucket[] = Array.from({ length: count }, (_, i) => {
    const start = new Date(first)
    start.setDate(first.getDate() + 7 * i)
    return { key: dayKey(start), start, seconds: 0 }
  })
  const index = new Map(buckets.map((b, i) => [b.key, i]))
  for (const r of rows) {
    const i = index.get(dayKey(weekStart(new Date(r.started_at))))
    if (i !== undefined) buckets[i].seconds += r.played_seconds
  }
  return buckets
}

/** The last [count] calendar months (oldest first) with the seconds watched in each. */
export function monthBuckets(rows: Pick<Row, "started_at" | "played_seconds">[], now: Date, count = 12): Bucket[] {
  const buckets: Bucket[] = Array.from({ length: count }, (_, i) => {
    const start = new Date(now.getFullYear(), now.getMonth() - (count - 1 - i), 1)
    return { key: `${start.getFullYear()}-${pad(start.getMonth() + 1)}`, start, seconds: 0 }
  })
  const index = new Map(buckets.map((b, i) => [b.key, i]))
  for (const r of rows) {
    const d = new Date(r.started_at)
    const i = index.get(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`)
    if (i !== undefined) buckets[i].seconds += r.played_seconds
  }
  return buckets
}

function top(entries: Map<string, Top>, limit: number): Top[] {
  return [...entries.values()].sort((a, b) => b.viewings - a.viewings || b.seconds - a.seconds || a.label.localeCompare(b.label)).slice(0, limit)
}

function topArtists(rows: Row[], limit: number): Top[] {
  const map = new Map<string, Top>()
  for (const r of rows) {
    if (!r.artist) continue
    const key = r.artist_key ?? r.artist.toLowerCase()
    const t = map.get(key) ?? { key, label: r.artist, detail: null, concertId: null, artistKey: r.artist_key, viewings: 0, seconds: 0 }
    t.viewings++
    t.seconds += r.played_seconds
    map.set(key, t)
  }
  return top(map, limit)
}

function topConcerts(rows: Row[], limit: number): Top[] {
  const map = new Map<string, Top>()
  for (const r of rows) {
    const t = map.get(r.concert_id) ?? {
      key: r.concert_id,
      label: r.artist ?? r.title ?? "",
      detail: [r.title && r.artist ? r.title : null, r.concert_date].filter(Boolean).join(" · ") || null,
      concertId: r.in_catalog ? r.concert_id : null,
      artistKey: r.artist_key,
      viewings: 0,
      seconds: 0,
    }
    t.viewings++
    t.seconds += r.played_seconds
    map.set(r.concert_id, t)
  }
  return top(map, limit)
}

/** Songs by number of viewings that reached them; the same song by different artists counts apart. */
function topSongs(db: Db, rows: Row[], limit: number): Top[] {
  if (rows.length === 0) return []
  const byId = new Map(rows.map((r) => [r.id, r]))
  const songs = stmt(db, "SELECT session_id, title, song_key FROM watch_session_song").all() as { session_id: string; title: string; song_key: string }[]
  const map = new Map<string, Top>()
  for (const s of songs) {
    const r = byId.get(s.session_id)
    if (!r) continue
    const key = `${(r.artist ?? "").toLowerCase()}\u0000${s.song_key}`
    const t = map.get(key) ?? { key, label: s.title, detail: r.artist, concertId: null, artistKey: r.artist_key, viewings: 0, seconds: 0 }
    t.viewings++
    map.set(key, t)
  }
  return top(map, limit)
}

export function watchingStats(db: Db, now = new Date()): WatchingStats {
  const all = sessions(db, now)
  const yearAgo = new Date(now.getFullYear() - 1, now.getMonth(), 1)
  const recent = all.filter((r) => new Date(r.started_at) >= yearAgo)

  // "Started, not finished": the newest viewing didn't finish and the concert still has a resume point.
  const latest = new Map<string, Row>()
  for (const r of all) latest.set(r.concert_id, r)
  const resumable = new Set(
    (stmt(db, "SELECT concert_id FROM playback_progress WHERE watched = 0").all() as { concert_id: string }[]).map((r) => r.concert_id),
  )
  const unfinished = [...latest.values()]
    .filter((r) => !r.finished && r.in_catalog && resumable.has(r.concert_id))
    .sort((a, b) => b.ended_at.localeCompare(a.ended_at))
    .slice(0, 10)
    .map((r) => ({
      concertId: r.concert_id,
      artist: r.artist,
      title: r.title,
      date: r.concert_date,
      share: r.duration_seconds ? Math.min(1, r.furthest_seconds / r.duration_seconds) : null,
      at: r.ended_at,
    }))

  const seen = new Set(all.filter((r) => r.in_catalog).map((r) => r.concert_id)).size
  const catalog = Number((stmt(db, "SELECT COUNT(*) AS n FROM concert WHERE content_type IS NOT 'home'").get() as { n: number }).n)
  const years = [...new Set(all.map((r) => new Date(r.started_at).getFullYear()))].sort((a, b) => b - a)

  return {
    viewings: all.length,
    seconds: all.reduce((s, r) => s + r.played_seconds, 0),
    concerts: new Set(all.map((r) => r.concert_id)).size,
    weeks: weekBuckets(recent, now),
    months: monthBuckets(recent, now),
    topArtists: topArtists(all, 10),
    topConcerts: topConcerts(all, 10),
    topSongs: topSongs(db, all, 10),
    unfinished,
    seen,
    catalog,
    years,
  }
}

export function yearSummary(db: Db, year: number, now = new Date()): YearSummary | null {
  const from = new Date(year, 0, 1).toISOString()
  const to = new Date(year + 1, 0, 1).toISOString()
  const rows = sessions(db, now, from, to)
  if (rows.length === 0) return null
  const decades = new Map<string, number>()
  for (const r of rows) {
    const y = /^(\d{3})\d/.exec(r.concert_date ?? "")?.[1]
    if (y) decades.set(`${y}0s`, (decades.get(`${y}0s`) ?? 0) + r.played_seconds)
  }
  const decade = [...decades.entries()].sort((a, b) => b[1] - a[1])[0]
  const longest = rows.reduce((a, b) => (b.played_seconds > a.played_seconds ? b : a))
  return {
    year,
    viewings: rows.length,
    seconds: rows.reduce((s, r) => s + r.played_seconds, 0),
    concerts: new Set(rows.map((r) => r.concert_id)).size,
    topArtists: topArtists(rows, 5),
    topSongs: topSongs(db, rows, 5),
    decade: decade ? { label: decade[0], seconds: decade[1] } : null,
    longest: {
      concertId: longest.concert_id,
      artist: longest.artist,
      title: longest.title,
      date: longest.concert_date,
      seconds: longest.played_seconds,
      at: longest.started_at,
    },
  }
}
