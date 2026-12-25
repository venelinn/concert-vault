// Flagged on a TV (spec 010, data-model.md `chapter_review`): concerts the owner flagged while watching,
// for one or more reasons (wrong chapters, won't play, sound, picture, subtitles, wrong info; 2026-12-24).
// Owner viewing data, so it changes in production too (constitution 3.1.0). Saving the chapters again
// clears the "chapters" reason; "Dismiss" in Settings → Chapters clears the flag. Both record the time
// (viewing_removal.review_removed_at), so an older flag from a TV can't bring it back.

import { effective, effectiveTitle, type ConcertRow } from "./concerts.ts"
import { nowIso, type Db } from "./connection.ts"
import { stmt } from "./statements.ts"
import { recordRemoval, removedAt } from "./viewing-removal.ts"

/** Why a concert was flagged. A flag without one (older TVs, backups) means "chapters". */
export const FLAG_REASONS = ["chapters", "playback", "sound", "picture", "subtitles", "info"] as const
export type FlagReason = (typeof FLAG_REASONS)[number]
export const isFlagReason = (v: unknown): v is FlagReason => typeof v === "string" && (FLAG_REASONS as readonly string[]).includes(v)

export type ReviewMark = {
  positionSeconds?: number | null
  song?: string | null
  device?: string | null
  reason?: FlagReason | null
  /** What the TV saw while playing: sound format and output, decoder, last error. */
  detail?: string | null
}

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
  reasons: FlagReason[]
  detail: string | null
}

/** The reasons stored on a row, in FLAG_REASONS order; none stored = "chapters". */
export function reasonsOf(raw: string | null): FlagReason[] {
  let list: unknown = null
  try {
    list = raw ? JSON.parse(raw) : null
  } catch {
    list = null
  }
  const set = new Set(Array.isArray(list) ? list.filter(isFlagReason) : [])
  return set.size ? FLAG_REASONS.filter((r) => set.has(r)) : ["chapters"]
}

const clean = (v: string | null | undefined, max: number): string | null => {
  const s = typeof v === "string" ? v.trim().slice(0, max) : ""
  return s || null
}
const seconds = (v: number | null | undefined): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null)

/**
 * Flags the concert for [mark.reason] ("chapters" when none), beside the reasons already there; a newer
 * flag also moves the spot and the details. Skipped when it isn't newer than the last time the flag was
 * cleared. Returns false for an unknown concert.
 */
export function flagForReview(db: Db, concertId: string, mark: ReviewMark = {}, at = nowIso()): boolean {
  if (!stmt(db, "SELECT 1 FROM concert WHERE id = ?").get(concertId)) return false
  const cleared = removedAt(db, concertId, "review")
  if (cleared && cleared >= at) return true
  const reason: FlagReason = isFlagReason(mark.reason) ? mark.reason : "chapters"
  const row = stmt(db, "SELECT flagged_at, reasons FROM chapter_review WHERE concert_id = ?").get(concertId) as { flagged_at: string; reasons: string | null } | undefined
  const reasons = JSON.stringify(row ? [...new Set([...reasonsOf(row.reasons), reason])] : [reason])
  if (!row) {
    stmt(db, "INSERT INTO chapter_review (concert_id, flagged_at, position_seconds, song, device, reasons, detail) VALUES (?, ?, ?, ?, ?, ?, ?)").run(
      concertId, at, seconds(mark.positionSeconds), clean(mark.song, 200), clean(mark.device, 60), reasons, clean(mark.detail, 400),
    )
  } else if (at > row.flagged_at) {
    stmt(db, "UPDATE chapter_review SET flagged_at = ?, position_seconds = ?, song = ?, device = ?, reasons = ?, detail = coalesce(?, detail) WHERE concert_id = ?").run(
      at, seconds(mark.positionSeconds), clean(mark.song, 200), clean(mark.device, 60), reasons, clean(mark.detail, 400), concertId,
    )
  } else {
    stmt(db, "UPDATE chapter_review SET reasons = ? WHERE concert_id = ?").run(reasons, concertId)
  }
  return true
}

/** Clears the whole flag (dismissed). Not flagged: only the time is recorded. */
export function clearReview(db: Db, concertId: string, at = nowIso()): void {
  stmt(db, "DELETE FROM chapter_review WHERE concert_id = ? AND flagged_at <= ?").run(concertId, at)
  recordRemoval(db, concertId, "review", at)
}

/**
 * Takes one reason off (fixed, e.g. the chapters were saved, or unflagged on a TV); the flag goes when
 * none is left. The time is recorded either way, so an older flag from a TV can't bring it back.
 */
export function clearReason(db: Db, concertId: string, reason: FlagReason, at = nowIso()): void {
  const row = stmt(db, "SELECT reasons FROM chapter_review WHERE concert_id = ?").get(concertId) as { reasons: string | null } | undefined
  const left = row ? reasonsOf(row.reasons).filter((r) => r !== reason) : []
  if (row && left.length > 0) {
    stmt(db, "UPDATE chapter_review SET reasons = ? WHERE concert_id = ?").run(JSON.stringify(left), concertId)
    recordRemoval(db, concertId, "review", at)
  } else clearReview(db, concertId, at)
}

/** Why the concert is flagged (empty when it isn't). */
export function flagReasons(db: Db, concertId: string): FlagReason[] {
  const row = stmt(db, "SELECT reasons FROM chapter_review WHERE concert_id = ?").get(concertId) as { reasons: string | null } | undefined
  return row ? reasonsOf(row.reasons) : []
}

export function isFlaggedForReview(db: Db, concertId: string): boolean {
  return stmt(db, "SELECT 1 FROM chapter_review WHERE concert_id = ?").get(concertId) !== undefined
}

/** Flagged for wrong chapters (what older TVs show as "Chapters flagged"). */
export function chaptersFlagged(db: Db, concertId: string): boolean {
  return flagReasons(db, concertId).includes("chapters")
}

export function reviewIdSet(db: Db): Set<string> {
  const rows = stmt(db, "SELECT concert_id FROM chapter_review").all() as { concert_id: string }[]
  return new Set(rows.map((r) => r.concert_id))
}

/** How many flagged concerts wait (the badge in Settings). */
export function reviewCount(db: Db): number {
  return (stmt(db, "SELECT count(*) AS n FROM chapter_review").get() as { n: number }).n
}

/** Flagged concerts, newest flag first. */
export function reviewQueue(db: Db): ReviewItem[] {
  const rows = stmt(
    db,
    `SELECT c.*, r.flagged_at AS r_flagged_at, r.position_seconds AS r_position, r.song AS r_song, r.device AS r_device,
       r.reasons AS r_reasons, r.detail AS r_detail
     FROM chapter_review r JOIN concert c ON c.id = r.concert_id
     ORDER BY r.flagged_at DESC`,
  ).all() as (ConcertRow & { r_flagged_at: string; r_position: number | null; r_song: string | null; r_device: string | null; r_reasons: string | null; r_detail: string | null })[]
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
      reasons: reasonsOf(row.r_reasons),
      detail: row.r_detail,
    }
  })
}
