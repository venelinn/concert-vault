// Per-source sync merge (FR-009, research R4). Only scan-owned fields change; overrides, notes,
// added_at, artwork choices and (unless dup_key changes) is_preferred are never touched.

import { findConcert, insertConcert, replaceMediaFiles, updateScanned, type ScannedFields } from "../db/concerts.ts"
import { nowIso, type Db } from "../db/connection.ts"
import { stmt } from "../db/statements.ts"
import type { FileWithDuration } from "./details.ts"

export type MergeOutcome = "added" | "updated" | "unchanged"

const SCANNED_KEYS: (keyof ScannedFields)[] = [
  "kind",
  "scanned_artist",
  "scanned_date",
  "scanned_venue",
  "scanned_city",
  "format",
  "media_type",
  "total_bytes",
  "duration_seconds",
  "quality",
]

export function upsertConcert(
  db: Db,
  sourceId: string,
  relPath: string,
  fields: ScannedFields,
  files: FileWithDuration[],
  now = nowIso(),
): { id: string; outcome: MergeOutcome } {
  const existing = findConcert(db, sourceId, relPath) ?? movedConcert(db, sourceId, relPath, files)
  if (!existing) {
    const id = insertConcert(db, { ...fields, source_id: sourceId, rel_path: relPath, now })
    replaceMediaFiles(db, id, files)
    return { id, outcome: "added" }
  }
  const changed = existing.status === "missing" || SCANNED_KEYS.some((k) => existing[k] !== fields[k])
  updateScanned(db, existing.id, fields, now)
  replaceMediaFiles(db, existing.id, files)
  return { id: existing.id, outcome: changed ? "updated" : "unchanged" }
}

/**
 * A concert of this source whose files are exactly [files], filed under another path: the same
 * concert, seen differently because its folder changed. A folder holding two videos is two concerts
 * (one per file); when one of them is removed, the folder becomes one concert of its own, at the
 * folder's path. It keeps its id, so overrides, notes, artwork and viewing history stay with it
 * (the path is moved here). A file can belong to only one concert per walk, so no other concert of
 * this walk can claim the same files.
 */
function movedConcert(db: Db, sourceId: string, relPath: string, files: FileWithDuration[]) {
  if (files.length === 0) return undefined
  const wanted = files.map((f) => f.rel_path).sort()
  const rows = stmt(
    db,
    `SELECT c.id FROM concert c JOIN media_file m ON m.concert_id = c.id
      WHERE c.source_id = ? AND c.rel_path <> ? AND m.rel_path = ?`,
  ).all(sourceId, relPath, wanted[0]) as { id: string }[]
  for (const { id } of rows) {
    const have = (stmt(db, "SELECT rel_path FROM media_file WHERE concert_id = ?").all(id) as { rel_path: string }[]).map((r) => r.rel_path).sort()
    if (have.length === wanted.length && have.every((p, i) => p === wanted[i])) {
      stmt(db, "UPDATE concert SET rel_path = ? WHERE id = ?").run(relPath, id)
      return findConcert(db, sourceId, relPath)
    }
  }
  return undefined
}

/**
 * Marks the source's concerts that weren't seen as missing. Call ONLY after a complete walk of a
 * reachable source (FR-009, SC-009). Returns how many concerts became missing.
 */
export function markMissing(db: Db, sourceId: string, seenRelPaths: Set<string>): number {
  const rows = stmt(db, "SELECT id, rel_path FROM concert WHERE source_id = ? AND status = 'present'").all(sourceId) as {
    id: string
    rel_path: string
  }[]
  const update = stmt(db, "UPDATE concert SET status = 'missing' WHERE id = ?")
  let count = 0
  for (const row of rows) {
    if (!seenRelPaths.has(row.rel_path)) {
      update.run(row.id)
      count++
    }
  }
  return count
}
