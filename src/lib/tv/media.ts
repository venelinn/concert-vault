// Finds a media file on disk for streaming to the TV (spec 002 FR-011, research T3). Read-only:
// files are only ever opened for reading (constitution IV), and never outside their source.

import { stat } from "node:fs/promises"
import type { Db } from "../db/connection.ts"
import { absoluteTargets } from "../play/vlc.ts"

export type MediaOnDisk = { path: string; size: number; name: string }

export async function resolveMediaFile(db: Db, fileId: string): Promise<MediaOnDisk | null> {
  // A concert's file, or one of its extras (FR-002 rule 3a), by id.
  const row = db
    .prepare(
      `SELECT m.rel_path AS rel_path, s.path AS root, c.status AS status
       FROM (SELECT id, concert_id, rel_path FROM media_file UNION ALL SELECT id, concert_id, rel_path FROM concert_extra) m
       JOIN concert c ON c.id = m.concert_id JOIN source s ON s.id = c.source_id
       WHERE m.id = ?`,
    )
    .get(fileId) as { rel_path: string; root: string; status: string } | undefined
  if (!row || row.status !== "present") return null
  const [abs] = absoluteTargets(row.root, [row.rel_path])
  if (!abs) return null
  try {
    const info = await stat(abs)
    if (!info.isFile()) return null
    return { path: abs, size: info.size, name: row.rel_path.slice(row.rel_path.lastIndexOf("/") + 1) }
  } catch {
    return null
  }
}
