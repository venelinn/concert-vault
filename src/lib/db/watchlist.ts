// My list (spec 002, data-model.md `watchlist_entry`). Owner viewing data: changes are allowed in
// production too (constitution 3.1.0), unlike catalog edits.

import { nowIso, type Db } from "./connection.ts"
import { stmt } from "./statements.ts"
import { recordRemoval } from "./viewing-removal.ts"

/** Adds the concert to My list. Already there: no-op, keeps the original `added_at`. Returns false for an unknown concert. */
export function addToList(db: Db, concertId: string, at = nowIso()): boolean {
  const known = stmt(db, "SELECT 1 FROM concert WHERE id = ?").get(concertId)
  if (!known) return false
  stmt(db, "INSERT INTO watchlist_entry (concert_id, added_at) VALUES (?, ?) ON CONFLICT (concert_id) DO NOTHING").run(concertId, at)
  return true
}

/** Removes the concert from My list (and remembers when, for merging TV changes). Not there: no-op. */
export function removeFromList(db: Db, concertId: string, at = nowIso()): void {
  stmt(db, "DELETE FROM watchlist_entry WHERE concert_id = ?").run(concertId)
  recordRemoval(db, concertId, "list", at)
}

export function isInList(db: Db, concertId: string): boolean {
  return stmt(db, "SELECT 1 FROM watchlist_entry WHERE concert_id = ?").get(concertId) !== undefined
}

/** Concert ids on My list, newest first. */
export function listIds(db: Db, limit?: number): string[] {
  const sql = "SELECT concert_id FROM watchlist_entry ORDER BY added_at DESC, concert_id" + (limit ? " LIMIT ?" : "")
  const rows = (limit ? stmt(db, sql).all(limit) : stmt(db, sql).all()) as { concert_id: string }[]
  return rows.map((r) => r.concert_id)
}

/** Set of ids on My list, for marking cards. */
export function listIdSet(db: Db): Set<string> {
  return new Set(listIds(db))
}
