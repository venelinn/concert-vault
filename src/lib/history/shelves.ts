// Viewing shelves for the TV home (spec 007 US5, US7): recently watched, most played and "On this day".
// Paired TVs get them from GET /home; with the NAS copy the TV builds the same rows itself.
import type { Db } from "../db/connection.ts"
import { stmt } from "../db/statements.ts"

const LIMIT = 20

/** Concerts still in the catalog, newest viewing first. */
export function recentlyWatchedIds(db: Db, limit = LIMIT): string[] {
  return (
    stmt(
      db,
      `SELECT ws.concert_id AS id FROM watch_session ws JOIN concert c ON c.id = ws.concert_id
       WHERE c.content_type IS NOT 'home'
       GROUP BY ws.concert_id ORDER BY MAX(ws.ended_at) DESC LIMIT ?`,
    ).all(limit) as { id: string }[]
  ).map((r) => r.id)
}

/** Concerts watched at least twice, most viewings first. */
export function mostPlayedIds(db: Db, limit = LIMIT): string[] {
  return (
    stmt(
      db,
      `SELECT ws.concert_id AS id FROM watch_session ws JOIN concert c ON c.id = ws.concert_id
       WHERE c.content_type IS NOT 'home'
       GROUP BY ws.concert_id HAVING COUNT(*) >= 2 ORDER BY COUNT(*) DESC, MAX(ws.ended_at) DESC LIMIT ?`,
    ).all(limit) as { id: string }[]
  ).map((r) => r.id)
}

/** Concerts recorded on [today]'s day and month in an earlier year (full dates only), newest first. */
export function onThisDayIds(db: Db, today = new Date(), limit = LIMIT): string[] {
  const md = `${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`
  return (
    stmt(
      db,
      `SELECT id FROM (SELECT c.id, COALESCE(c.date_override, c.scanned_date) AS d FROM concert c WHERE c.content_type IS NOT 'home')
       WHERE length(d) = 10 AND substr(d, 6) = ? AND CAST(substr(d, 1, 4) AS INTEGER) < ?
       ORDER BY d DESC LIMIT ?`,
    ).all(md, today.getFullYear(), limit) as { id: string }[]
  ).map((r) => r.id)
}
