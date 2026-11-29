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
  const existing = findConcert(db, sourceId, relPath)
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
