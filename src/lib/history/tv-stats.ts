// Stats for the TV (GET /stats, the NAS copy): how much was watched in the last 7, 30 or 180 days, when,
// and which bands most, with their artwork. A short summary in the style of Cinaura's stats screen; the
// web's Stats → Watching has the details. Times of day and weekdays are the Mac's local time.

import { artistArtFor, backdropsFor, postersFor } from "../artwork/repo.ts"
import type { Db } from "../db/connection.ts"
import { stmt } from "../db/statements.ts"
import { artUrl } from "../tv/present.ts"

export const STATS_PERIODS = [7, 30, 180] as const
export type StatsPeriod = (typeof STATS_PERIODS)[number]

export type StatsSession = {
  concertId: string
  startedAt: string
  seconds: number
  /** Documentary or movie (content_type "film"). */
  film: boolean
  artistKey: string | null
  artist: string | null
}

export type TopArtist = {
  artistKey: string
  name: string
  seconds: number
  /** Share of all time watched, 0–100. */
  share: number
  genre: string | null
  backdrop: string | null
  /** Most watched concerts of the band first. */
  concertIds: string[]
  posters: string[]
}

export type TvStats = {
  days: number
  seconds: number
  viewings: number
  concerts: number
  artists: number
  songs: number
  /** Seconds of concerts vs documentaries and movies. */
  concertSeconds: number
  filmSeconds: number
  /** 0 = Monday … 6 = Sunday; null with nothing watched. */
  busiestDay: number | null
  /** The four hours watched most, as [from, to) hours of the day; null with nothing watched. */
  busiestHours: [number, number] | null
  averageSeconds: number
  /** Seconds watched by weekday (Monday first) and hour of the day it started. */
  heat: number[][]
  top: Omit<TopArtist, "genre" | "backdrop" | "posters">[]
}

const weekday = (d: Date) => (d.getDay() + 6) % 7

/** The numbers, from the viewings in the period (pure). */
export function summarize(sessions: StatsSession[], songs: number, days: number): TvStats {
  const heat = Array.from({ length: 7 }, () => Array<number>(24).fill(0))
  let seconds = 0
  let filmSeconds = 0
  const byArtist = new Map<string, { name: string; seconds: number; concerts: Map<string, number> }>()
  for (const s of sessions) {
    const d = new Date(s.startedAt)
    heat[weekday(d)][d.getHours()] += s.seconds
    seconds += s.seconds
    if (s.film) filmSeconds += s.seconds
    if (s.artistKey) {
      const a = byArtist.get(s.artistKey) ?? { name: s.artist ?? s.artistKey, seconds: 0, concerts: new Map() }
      a.seconds += s.seconds
      a.concerts.set(s.concertId, (a.concerts.get(s.concertId) ?? 0) + s.seconds)
      byArtist.set(s.artistKey, a)
    }
  }
  const dayTotals = heat.map((row) => row.reduce((n, x) => n + x, 0))
  const hourTotals = Array.from({ length: 24 }, (_, h) => heat.reduce((n, row) => n + row[h], 0))
  let bestHour = 0
  let bestWindow = -1
  for (let h = 0; h < 24; h++) {
    const w = [0, 1, 2, 3].reduce((n, i) => n + hourTotals[(h + i) % 24], 0)
    if (w > bestWindow) [bestWindow, bestHour] = [w, h]
  }
  const top = [...byArtist.entries()]
    .sort((a, b) => b[1].seconds - a[1].seconds)
    .slice(0, 5)
    .map(([artistKey, a]) => ({
      artistKey,
      name: a.name,
      seconds: Math.round(a.seconds),
      share: seconds > 0 ? Math.round((a.seconds / seconds) * 100) : 0,
      concertIds: [...a.concerts.entries()].sort((x, y) => y[1] - x[1]).map(([id]) => id),
    }))
  return {
    days,
    seconds: Math.round(seconds),
    viewings: sessions.length,
    concerts: new Set(sessions.map((s) => s.concertId)).size,
    artists: byArtist.size,
    songs,
    concertSeconds: Math.round(seconds - filmSeconds),
    filmSeconds: Math.round(filmSeconds),
    busiestDay: seconds > 0 ? dayTotals.indexOf(Math.max(...dayTotals)) : null,
    busiestHours: seconds > 0 ? [bestHour, (bestHour + 4) % 24] : null,
    averageSeconds: sessions.length > 0 ? Math.round(seconds / sessions.length) : 0,
    heat: heat.map((row) => row.map(Math.round)),
    top,
  }
}

/** What GET /stats answers: the numbers, with the top bands' artwork. */
export type TvStatsView = Omit<TvStats, "top"> & { top: TopArtist[] }

/** The stats for the last `days` days, with the top bands' artwork. */
export function tvStats(db: Db, days: number, now = new Date()): TvStatsView {
  const since = new Date(now.getTime() - days * 86_400_000).toISOString()
  const rows = stmt(
    db,
    `SELECT w.concert_id AS concertId, w.started_at AS startedAt, w.played_seconds AS seconds,
            c.content_type = 'film' AS film, c.artist_key AS artistKey, COALESCE(c.artist_override, c.scanned_artist, w.artist) AS artist
     FROM watch_session w LEFT JOIN concert c ON c.id = w.concert_id
     WHERE w.started_at >= ? AND c.content_type IS NOT 'home' ORDER BY w.started_at`,
  ).all(since) as (Omit<StatsSession, "film"> & { film: number | null })[]
  const songs = (
    stmt(db, "SELECT COUNT(DISTINCT s.song_key) AS n FROM watch_session_song s JOIN watch_session w ON w.id = s.session_id WHERE w.started_at >= ?").get(since) as { n: number }
  ).n
  const stats = summarize(
    rows.map((r) => ({ ...r, film: r.film === 1 })),
    songs,
    days,
  )
  const keys = stats.top.map((t) => t.artistKey)
  const bandArt = artistArtFor(db, keys)
  const genres = new Map(
    (keys.length ? (db.prepare(`SELECT artist_key, genre FROM artist_lookup WHERE artist_key IN (${keys.map(() => "?").join(",")})`).all(...keys) as { artist_key: string; genre: string | null }[]) : []).map((r) => [r.artist_key, r.genre]),
  )
  const ids = stats.top.flatMap((t) => t.concertIds)
  const posters = postersFor(db, ids)
  const backdrops = backdropsFor(db, ids)
  return {
    ...stats,
    top: stats.top.map((t) => ({
      ...t,
      genre: genres.get(t.artistKey)?.split(/[,/;]/)[0]?.trim() || null,
      backdrop: artUrl(bandArt.get(t.artistKey)?.backdrop ?? t.concertIds.map((id) => backdrops.get(id)).find(Boolean) ?? null, "sm"),
      posters: t.concertIds.map((id) => artUrl(posters.get(id), "sm")).filter((u): u is string => u !== null).slice(0, 5),
    })),
  }
}
