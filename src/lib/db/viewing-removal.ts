// When the owner removed a concert from My list or cleared its progress (spec 003 data-model.md
// viewing_removal). Merging TV changes compares against these, so "newest wins" also holds for removals.

import { nowIso, type Db } from "./connection.ts"
import { stmt } from "./statements.ts"

export type RemovalKind = "list" | "progress" | "review"

const COLUMN: Record<RemovalKind, string> = { list: "list_removed_at", progress: "progress_removed_at", review: "review_removed_at" }

/** Records a removal at [at] (keeps the later of the stored time and [at]). Unknown concerts: no-op. */
export function recordRemoval(db: Db, concertId: string, kind: RemovalKind, at = nowIso()): void {
  const col = COLUMN[kind]
  stmt(
    db,
    `INSERT INTO viewing_removal (concert_id, ${col}) SELECT id, ? FROM concert WHERE id = ?
     ON CONFLICT (concert_id) DO UPDATE SET ${col} = CASE WHEN ${col} IS NULL OR ${col} < excluded.${col} THEN excluded.${col} ELSE ${col} END`,
  ).run(at, concertId)
}

/** The last removal time of [kind] for [concertId], or null. */
export function removedAt(db: Db, concertId: string, kind: RemovalKind): string | null {
  const row = stmt(db, `SELECT ${COLUMN[kind]} AS at FROM viewing_removal WHERE concert_id = ?`).get(concertId) as { at: string | null } | undefined
  return row?.at ?? null
}
