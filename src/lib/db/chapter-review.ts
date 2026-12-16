// Chapters to review (spec 010, data-model.md `chapter_review`): concerts the owner flagged on a TV
// because the song marks are wrong. Owner viewing data, so it changes in production too (constitution
// 3.1.0). Saving the chapters again, or "Dismiss" in Settings → Chapters, clears the flag and records
// the time (viewing_removal.review_removed_at), so an older flag from a TV can't bring it back.

import { effective, effectiveTitle, type ConcertRow } from "./concerts.ts"
import { nowIso, type Db } from "./connection.ts"
import { stmt } from "./statements.ts"
import { recordRemoval, removedAt } from "./viewing-removal.ts"

export type ReviewMark = { positionSeconds?: number | null; song?: string | null; device?: string | null }

export type ReviewItem = {
  id: string
  artist: string | null
  title: string | null
  venue: string | null
  date: string | null
  flaggedAt: string
  positionSeconds: number | null
  song: string | null
  device: string | null
}

const clean = (v: string | null | undefined, max: number): string | null => {
  const s = typeof v === "string" ? v.trim().slice(0, max) : ""
  return s || null
}
const seconds = (v: number | null | undefined): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null)

/**
 * Flags the concert (or moves an existing flag to the newer spot). Skipped when it isn't newer than
 * the flag already there or the last time it was cleared. Returns false for an unknown concert.
 */
export function flagForReview(db: Db, concertId: string, mark: ReviewMark = {}, at = nowIso()): boolean {
  if (!stmt(db, "SELECT 1 FROM concert WHERE id = ?").get(concertId)) return false
  const cleared = removedAt(db, concertId, "review")
  if (cleared && cleared >= at) return true
  stmt(
    db,
    `INSERT INTO chapter_review (concert_id, flagged_at, position_seconds, song, device) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (concert_id) DO UPDATE SET flagged_at = excluded.flagged_at, position_seconds = excluded.position_seconds,
       song = excluded.song, device = excluded.device
     WHERE excluded.flagged_at > chapter_review.flagged_at`,
  ).run(concertId, at, seconds(mark.positionSeconds), clean(mark.song, 200), clean(mark.device, 60))
  return true
}

/** Clears the flag (fixed, dismissed, or unflagged on a TV). Not flagged: only the time is recorded. */
export function clearReview(db: Db, concertId: string, at = nowIso()): void {
  stmt(db, "DELETE FROM chapter_review WHERE concert_id = ? AND flagged_at <= ?").run(concertId, at)
  recordRemoval(db, concertId, "review", at)
}

export function isFlaggedForReview(db: Db, concertId: string): boolean {
  return stmt(db, "SELECT 1 FROM chapter_review WHERE concert_id = ?").get(concertId) !== undefined
}

export function reviewIdSet(db: Db): Set<string> {
  const rows = stmt(db, "SELECT concert_id FROM chapter_review").all() as { concert_id: string }[]
  return new Set(rows.map((r) => r.concert_id))
}

/** How many concerts wait for a chapters review (the badge in Settings). */
export function reviewCount(db: Db): number {
  return (stmt(db, "SELECT count(*) AS n FROM chapter_review").get() as { n: number }).n
}

/** Flagged concerts, newest flag first. */
export function reviewQueue(db: Db): ReviewItem[] {
  const rows = stmt(
    db,
    `SELECT c.*, r.flagged_at AS r_flagged_at, r.position_seconds AS r_position, r.song AS r_song, r.device AS r_device
     FROM chapter_review r JOIN concert c ON c.id = r.concert_id
     ORDER BY r.flagged_at DESC`,
  ).all() as (ConcertRow & { r_flagged_at: string; r_position: number | null; r_song: string | null; r_device: string | null })[]
  return rows.map((row) => {
    const e = effective(row)
    return {
      id: row.id,
      artist: e.artist,
      title: effectiveTitle(row),
      venue: e.venue,
      date: e.date,
      flaggedAt: row.r_flagged_at,
      positionSeconds: row.r_position,
      song: row.r_song,
      device: row.r_device,
    }
  })
}
