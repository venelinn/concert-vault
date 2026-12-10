// Viewings sent by the TVs (spec 007 contracts/viewing-sessions.md): validated here and stored once per
// id, whether they arrive in a NAS viewing file or through POST /sessions. History is never merged away.
import type { Db } from "../db/connection.ts"
import { stmt } from "../db/statements.ts"
import { TITLE_SQL } from "../db/concerts.ts"
import { songKey } from "./song-key.ts"

export type SessionIn = {
  id: string
  concertId: string
  startedAt: string
  endedAt: string
  played: number
  furthest: number
  duration: number | null
  finished: boolean
  songs: { n: number; title: string }[]
}

export type SessionSource = "nas" | "paired"

/** Shorter playbacks are never viewings (FR-001). */
export const MIN_SESSION_SECONDS = 30
const MAX_SONGS = 200

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v)

/** A well-formed session, or null (invalid sessions are skipped, never fatal). */
export function parseSession(raw: unknown): SessionIn | null {
  if (raw === null || typeof raw !== "object") return null
  const r = raw as Record<string, unknown>
  if (typeof r.id !== "string" || !UUID.test(r.id)) return null
  if (typeof r.concertId !== "string" || r.concertId.length === 0 || r.concertId.length > 64) return null
  if (typeof r.startedAt !== "string" || !TIME.test(r.startedAt) || typeof r.endedAt !== "string" || !TIME.test(r.endedAt)) return null
  if (r.endedAt < r.startedAt) return null
  if (!finite(r.played) || r.played < MIN_SESSION_SECONDS || !finite(r.furthest) || r.furthest < 0) return null
  const duration = finite(r.duration) && r.duration > 0 ? r.duration : null
  const songs: SessionIn["songs"] = []
  if (Array.isArray(r.songs)) {
    for (const s of r.songs.slice(0, MAX_SONGS)) {
      if (s === null || typeof s !== "object") continue
      const { n, title } = s as Record<string, unknown>
      if (!Number.isInteger(n) || (n as number) < 1 || typeof title !== "string" || !title.trim()) continue
      songs.push({ n: n as number, title: title.trim().slice(0, 200) })
    }
  }
  return {
    id: r.id.toLowerCase(),
    concertId: r.concertId,
    startedAt: r.startedAt,
    endedAt: r.endedAt,
    played: r.played,
    furthest: r.furthest,
    duration,
    finished: r.finished === true,
    songs,
  }
}

/**
 * Stores a viewing unless its id is already there. Returns true when it was new. Labels are copied from
 * the catalog so the history still reads well after the concert is removed.
 */
export function storeSession(db: Db, deviceId: string, s: SessionIn, source: SessionSource): boolean {
  const concert = stmt(
    db,
    `SELECT COALESCE(c.artist_override, c.scanned_artist) AS artist, ${TITLE_SQL} AS title,
            COALESCE(c.date_override, c.scanned_date) AS date
     FROM concert c WHERE c.id = ?`,
  ).get(s.concertId) as { artist: string | null; title: string | null; date: string | null } | undefined
  const result = stmt(
    db,
    `INSERT OR IGNORE INTO watch_session (id, device_id, concert_id, artist, title, concert_date, started_at, ended_at,
       played_seconds, furthest_seconds, duration_seconds, finished, source)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    s.id, deviceId, s.concertId, concert?.artist ?? null, concert?.title ?? null, concert?.date ?? null,
    s.startedAt, s.endedAt, s.played, s.furthest, s.duration, s.finished ? 1 : 0, source,
  )
  if (Number(result.changes) === 0) return false
  const song = stmt(db, "INSERT OR IGNORE INTO watch_session_song (session_id, position, title, song_key) VALUES (?, ?, ?, ?)")
  for (const x of s.songs) {
    const key = songKey(x.title)
    if (key) song.run(s.id, x.n, x.title, key)
  }
  return true
}

/** Stores a batch from a paired TV; returns every id the Mac now holds (new or already stored). */
export function storeSessions(db: Db, deviceId: string, raw: unknown[], source: SessionSource): { stored: string[]; invalid: number } {
  const stored: string[] = []
  let invalid = 0
  db.exec("BEGIN")
  try {
    for (const r of raw) {
      const s = parseSession(r)
      if (!s) {
        invalid++
        continue
      }
      storeSession(db, deviceId, s, source)
      stored.push(s.id)
    }
    db.exec("COMMIT")
  } catch (e) {
    db.exec("ROLLBACK")
    throw e
  }
  return { stored, invalid }
}

/** Removes all watch history (Stats → Clear history). */
export function clearHistory(db: Db): number {
  stmt(db, "DELETE FROM watch_session_song").run()
  return Number(stmt(db, "DELETE FROM watch_session").run().changes)
}

/** Per concert: viewings and the newest one (snapshot and GET /index; spec 007 data-model.md). */
export function playCounts(db: Db): Map<string, { playCount: number; lastPlayedAt: string }> {
  const rows = stmt(db, "SELECT concert_id, COUNT(*) AS n, MAX(ended_at) AS last FROM watch_session GROUP BY concert_id").all() as {
    concert_id: string
    n: number
    last: string
  }[]
  return new Map(rows.map((r) => [r.concert_id, { playCount: Number(r.n), lastPlayedAt: r.last }]))
}
