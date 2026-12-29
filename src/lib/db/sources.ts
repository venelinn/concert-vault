// Source repository (data-model.md `source`). Path validation lives in src/lib/sources/paths.ts.

import { randomUUID } from "node:crypto"
import { constants } from "node:fs"
import { access, stat } from "node:fs/promises"
import { nowIso, transaction, type Db } from "./connection.ts"
import { stmt } from "./statements.ts"

export type SourceRow = {
  id: string
  name: string
  path: string
  added_at: string
  last_synced_at: string | null
  write_sidecars: number
  home_videos: number
}

export type SourceWithCounts = SourceRow & { concerts: number; withNotes: number }

export function listSources(db: Db): SourceRow[] {
  return stmt(db, "SELECT * FROM source ORDER BY lower(name)").all() as SourceRow[]
}

export function getSource(db: Db, id: string): SourceRow | undefined {
  return stmt(db, "SELECT * FROM source WHERE id = ?").get(id) as SourceRow | undefined
}

export function listSourcesWithCounts(db: Db): SourceWithCounts[] {
  return stmt(
    db,
    `SELECT s.*, COUNT(c.id) AS concerts, COALESCE(SUM(CASE WHEN c.notes <> '' THEN 1 ELSE 0 END), 0) AS withNotes
     FROM source s LEFT JOIN concert c ON c.source_id = s.id
     GROUP BY s.id ORDER BY lower(s.name)`,
  ).all() as SourceWithCounts[]
}

export function nameTaken(db: Db, name: string, exceptId?: string): boolean {
  const row = stmt(db, "SELECT id FROM source WHERE lower(name) = lower(?)").get(name.trim()) as
    | { id: string }
    | undefined
  return Boolean(row && row.id !== exceptId)
}

/** Inserts a source. `path` must already be validated and resolved (FR-006). */
export function insertSource(db: Db, input: { path: string; name: string }): string {
  const id = randomUUID()
  stmt(db, "INSERT INTO source (id, name, path, added_at) VALUES (?, ?, ?, ?)").run(
    id,
    input.name.trim(),
    input.path,
    nowIso(),
  )
  return id
}

export function renameSource(db: Db, id: string, name: string): void {
  stmt(db, "UPDATE source SET name = ? WHERE id = ?").run(name.trim(), id)
}

/** Changes a source's folder; concerts keep their identity (FR-005). */
export function relocateSource(db: Db, id: string, path: string): void {
  stmt(db, "UPDATE source SET path = ? WHERE id = ?").run(path, id)
}

/** Opt-in for writing Kodi/Jellyfin sidecars next to this source's media (FR-055). */
export function setWriteSidecars(db: Db, id: string, on: boolean): void {
  stmt(db, "UPDATE source SET write_sidecars = ? WHERE id = ?").run(on ? 1 : 0, id)
}

/** Spec 018: the folder holds home videos. Its items follow, except those the owner typed by hand. */
export function setHomeVideos(db: Db, id: string, on: boolean): void {
  transaction(db, () => {
    stmt(db, "UPDATE source SET home_videos = ? WHERE id = ?").run(on ? 1 : 0, id)
    applySourceType(db, id)
  })
}

/**
 * Items the owner didn't type by hand follow their source's Home videos switch. Run when the switch
 * changes and after each sync (a new item, or one that moved in from another folder).
 */
export function applySourceType(db: Db, id: string): void {
  const home = (stmt(db, "SELECT home_videos FROM source WHERE id = ?").get(id) as { home_videos: number } | undefined)?.home_videos === 1
  if (home) stmt(db, "UPDATE concert SET content_type = 'home' WHERE source_id = ? AND type_by_owner = 0 AND content_type IS NOT 'home'").run(id)
  else stmt(db, "UPDATE concert SET content_type = NULL WHERE source_id = ? AND type_by_owner = 0 AND content_type = 'home'").run(id)
}

export function markSynced(db: Db, id: string, at = nowIso()): void {
  stmt(db, "UPDATE source SET last_synced_at = ? WHERE id = ?").run(at, id)
}

/** Concert artwork cache keys owned by a source, so callers can delete the cached files. */
export function sourceArtworkCacheKeys(db: Db, id: string): string[] {
  return (
    stmt(
      db,
      `SELECT a.cache_key FROM artwork a JOIN concert c ON c.id = a.concert_id WHERE c.source_id = ?`,
    ).all(id) as { cache_key: string }[]
  ).map((r) => r.cache_key)
}

/**
 * Removes a source's catalog data: its concerts, media files and concert artwork (cascade), and
 * duplicate dismissals that name it. Files on disk are never touched (FR-012).
 */
export function removeSource(db: Db, id: string): void {
  transaction(db, () => {
    stmt(db, "DELETE FROM duplicate_dismissal WHERE ('\n' || members_signature) LIKE ?").run(`%\n${id}:%`)
    stmt(db, "DELETE FROM source WHERE id = ?").run(id)
  })
}

/** Online = exists, is a directory and is readable (computed, never stored). */
export async function isOnline(path: string): Promise<boolean> {
  try {
    const info = await stat(path)
    if (!info.isDirectory()) return false
    await access(path, constants.R_OK | constants.X_OK)
    return true
  } catch {
    return false
  }
}
