// Playback progress (spec 002 US5, data-model.md `playback_progress`). One row per concert, shared by
// all TVs, last write wins. Owner viewing data: changes are allowed in production too.

import type { Db } from "./connection.ts"
import { stmt } from "./statements.ts"
import { recordRemoval } from "./viewing-removal.ts"

/** Played share at which a concert counts as watched (FR-020). */
export const WATCHED_SHARE = 0.9
/** Below this, a start isn't worth resuming or listing in Continue watching. */
export const MIN_PROGRESS_SECONDS = 30

export type ProgressReport = {
  fileId: string | null
  /** Position within [fileId]. */
  positionSeconds: number
  /** Position across the whole concert (earlier files + position). */
  playedSeconds: number
  durationSeconds: number | null
}

export type ProgressRow = {
  concert_id: string
  media_file_id: string | null
  position_seconds: number
  played_seconds: number
  duration_seconds: number | null
  watched: number
  watched_at: string | null
  updated_at: string
}

export type ProgressView = { playedSeconds: number; durationSeconds: number | null; watched: boolean }

const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0

function reachedEnd(played: number, duration: number | null): boolean {
  return duration !== null && duration > 0 && played >= WATCHED_SHARE * duration
}

function inProgress(row: Pick<ProgressRow, "played_seconds" | "duration_seconds">): boolean {
  return row.played_seconds >= MIN_PROGRESS_SECONDS && !reachedEnd(row.played_seconds, row.duration_seconds)
}

/**
 * Records where playback is. Reaching 90% marks the concert watched. Playing a watched concert again
 * starts a new viewing (owner decision 2026-12-01): below 90% it is in progress again and back in
 * Continue watching, until it reaches 90% again. Returns null for an unknown concert or a bad report.
 */
export function reportProgress(db: Db, concertId: string, report: ProgressReport, now = new Date().toISOString()): { watched: boolean } | null {
  if (!finite(report.positionSeconds) || !finite(report.playedSeconds)) return null
  if (report.durationSeconds !== null && !finite(report.durationSeconds)) return null
  if (!stmt(db, "SELECT 1 FROM concert WHERE id = ?").get(concertId)) return null
  if (report.fileId !== null && !stmt(db, "SELECT 1 FROM media_file WHERE id = ? AND concert_id = ?").get(report.fileId, concertId)) return null

  const before = getProgress(db, concertId)
  const duration = report.durationSeconds ?? before?.duration_seconds ?? null
  const nowWatched = reachedEnd(report.playedSeconds, duration)
  const watched = nowWatched
  // Keep when it was first finished while it stays finished; a new viewing clears it.
  const watchedAt = watched ? (before?.watched ? before.watched_at : now) : null
  stmt(
    db,
    `INSERT INTO playback_progress (concert_id, media_file_id, position_seconds, played_seconds, duration_seconds, watched, watched_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (concert_id) DO UPDATE SET media_file_id = excluded.media_file_id, position_seconds = excluded.position_seconds,
       played_seconds = excluded.played_seconds, duration_seconds = excluded.duration_seconds, watched = excluded.watched,
       watched_at = excluded.watched_at, updated_at = excluded.updated_at`,
  ).run(concertId, report.fileId, report.positionSeconds, report.playedSeconds, duration, watched ? 1 : 0, watchedAt, now)
  return { watched }
}

/** "Start over" / "Mark unwatched": forgets position and the watched mark. */
export function clearProgress(db: Db, concertId: string, at = new Date().toISOString()): void {
  stmt(db, "DELETE FROM playback_progress WHERE concert_id = ?").run(concertId)
  recordRemoval(db, concertId, "progress", at)
}

/** "Mark watched" without playing. Returns false for an unknown concert. */
export function markWatched(db: Db, concertId: string, now = new Date().toISOString()): boolean {
  const concert = stmt(db, "SELECT duration_seconds FROM concert WHERE id = ?").get(concertId) as { duration_seconds: number | null } | undefined
  if (!concert) return false
  const duration = concert.duration_seconds
  stmt(
    db,
    `INSERT INTO playback_progress (concert_id, media_file_id, position_seconds, played_seconds, duration_seconds, watched, watched_at, updated_at)
     VALUES (?, NULL, 0, ?, ?, 1, ?, ?)
     ON CONFLICT (concert_id) DO UPDATE SET watched = 1, watched_at = COALESCE(playback_progress.watched_at, excluded.watched_at), updated_at = excluded.updated_at`,
  ).run(concertId, duration ?? 0, duration, now, now)
  return true
}

export function getProgress(db: Db, concertId: string): ProgressRow | undefined {
  return stmt(db, "SELECT * FROM playback_progress WHERE concert_id = ?").get(concertId) as ProgressRow | undefined
}

/** Concerts started but not finished, most recently played first (FR-021). */
export function continueWatchingIds(db: Db, limit = 24): string[] {
  const rows = stmt(db, "SELECT * FROM playback_progress WHERE watched = 0 ORDER BY updated_at DESC, concert_id").all() as ProgressRow[]
  return rows.filter(inProgress).slice(0, limit).map((r) => r.concert_id)
}

/** Where to resume: the file and position, when the concert was left part-way. */
export function resumeFor(db: Db, concertId: string): { fileId: string | null; positionSeconds: number; playedSeconds: number } | null {
  const row = getProgress(db, concertId)
  if (!row || row.watched || !inProgress(row)) return null
  return { fileId: row.media_file_id, positionSeconds: row.position_seconds, playedSeconds: row.played_seconds }
}

/** Progress for marking cards (a bar on posters, "Watched"). */
export function progressMap(db: Db): Map<string, ProgressView> {
  const rows = stmt(db, "SELECT * FROM playback_progress").all() as ProgressRow[]
  return new Map(rows.map((r) => [r.concert_id, { playedSeconds: r.played_seconds, durationSeconds: r.duration_seconds, watched: Boolean(r.watched) }]))
}
