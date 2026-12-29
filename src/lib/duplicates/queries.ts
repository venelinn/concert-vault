// Duplicate groups (FR-023–FR-027, research R10): concerts sharing a `dup_key` (artist + full date).
// A dismissed group stays hidden only while its set of copies is unchanged (members signature).

import { randomUUID } from "node:crypto"
import { TITLE_SQL, ensureDerivedUpToDate } from "../db/concerts.ts"
import { nowIso, transaction, type Db } from "../db/connection.ts"
import type { ConcertQuality } from "../scan/quality.ts"
import { parseQuality } from "../db/queries.ts"
import { showPart, type ShowPart } from "./compare.ts"
import { membersSignature } from "./keys.ts"

export type DuplicateMember = {
  id: string
  artist: string | null
  date: string | null
  title: string | null
  venue: string | null
  city: string | null
  format: string
  mediaType: "audio" | "video"
  totalBytes: number
  durationSeconds: number | null
  relPath: string
  sourceId: string
  sourceName: string
  /** The full path on disk: the source's folder + relPath (Duplicates shows it, so the owner can find the file). */
  fullPath: string
  /** The show without its bonus files (length, size and the extras apart), what copies are compared on. */
  show: ShowPart
  status: "present" | "missing"
  isPreferred: boolean
  artistKey: string | null
  quality: ConcertQuality | null
}

export type DuplicateGroup = { dupKey: string; artist: string | null; date: string | null; dismissed: boolean; members: DuplicateMember[] }

type Row = {
  id: string; artist: string | null; date: string | null; title: string | null; venue: string | null; city: string | null; format: string
  media_type: "audio" | "video"; total_bytes: number; duration_seconds: number | null; rel_path: string; source_id: string; source_name: string; source_path: string; status: "present" | "missing"
  is_preferred: number; artist_key: string | null; quality: string | null; dup_key: string; sort_artist: string | null
}

function allGroups(db: Db): DuplicateGroup[] {
  ensureDerivedUpToDate(db)
  const rows = db
    .prepare(
      `SELECT c.id, COALESCE(c.artist_override, c.scanned_artist) AS artist, COALESCE(c.date_override, c.scanned_date) AS date,
              ${TITLE_SQL} AS title, NULLIF(COALESCE(c.venue_override, c.scanned_venue), '') AS venue, NULLIF(COALESCE(c.city_override, c.scanned_city), '') AS city,
              c.format, c.media_type, c.total_bytes, c.duration_seconds, c.rel_path, c.source_id, s.name AS source_name, s.path AS source_path, c.status, c.is_preferred,
              c.artist_key, c.quality, c.dup_key, c.sort_artist
       FROM concert c JOIN source s ON s.id = c.source_id
       WHERE c.content_type IS NOT 'home'
         AND c.dup_key IN (SELECT dup_key FROM concert WHERE dup_key IS NOT NULL AND content_type IS NOT 'home' GROUP BY dup_key HAVING COUNT(*) > 1)
       ORDER BY c.sort_artist, c.sort_date, c.dup_key, s.name, c.rel_path`,
    )
    .all() as Row[]
  const dismissals = new Set((db.prepare("SELECT dup_key, members_signature FROM duplicate_dismissal").all() as { dup_key: string; members_signature: string }[]).map((d) => `${d.dup_key}\n${d.members_signature}`))
  const files = new Map<string, { relPath: string; bytes: number; durationSeconds: number | null }[]>()
  if (rows.length) {
    const fileRows = db
      .prepare(`SELECT concert_id, rel_path, bytes, duration_seconds FROM media_file WHERE concert_id IN (SELECT value FROM json_each(?))`)
      .all(JSON.stringify(rows.map((r) => r.id))) as { concert_id: string; rel_path: string; bytes: number; duration_seconds: number | null }[]
    for (const f of fileRows) {
      const list = files.get(f.concert_id) ?? []
      list.push({ relPath: f.rel_path, bytes: f.bytes, durationSeconds: f.duration_seconds })
      files.set(f.concert_id, list)
    }
  }
  const groups = new Map<string, DuplicateGroup>()
  for (const r of rows) {
    let g = groups.get(r.dup_key)
    if (!g) groups.set(r.dup_key, (g = { dupKey: r.dup_key, artist: r.artist, date: r.date, dismissed: false, members: [] }))
    g.members.push({
      id: r.id, artist: r.artist, date: r.date, title: r.title, venue: r.venue, city: r.city, format: r.format, mediaType: r.media_type,
      totalBytes: r.total_bytes, durationSeconds: r.duration_seconds, relPath: r.rel_path, sourceId: r.source_id, sourceName: r.source_name, fullPath: `${r.source_path.replace(/\/+$/, "")}/${r.rel_path}`,
      show: files.has(r.id) ? showPart(r.rel_path, files.get(r.id)!) : { seconds: r.duration_seconds, bytes: r.total_bytes, extras: { count: 0, seconds: 0, bytes: 0 } }, status: r.status,
      isPreferred: r.is_preferred === 1, artistKey: r.artist_key, quality: parseQuality(r.quality),
    })
  }
  for (const g of groups.values()) g.dismissed = dismissals.has(`${g.dupKey}\n${signatureOf(g)}`)
  return [...groups.values()]
}

function signatureOf(g: DuplicateGroup): string {
  return membersSignature(g.members.map((m) => ({ sourceId: m.sourceId, relPath: m.relPath })))
}

/** Open groups (or only dismissed ones), optionally those with a copy in one source. */
export function duplicateGroups(db: Db, options: { dismissed?: boolean; sourceId?: string | null } = {}): DuplicateGroup[] {
  return allGroups(db).filter((g) => g.dismissed === Boolean(options.dismissed) && (!options.sourceId || g.members.some((m) => m.sourceId === options.sourceId)))
}

export function openGroupCount(db: Db): number {
  return duplicateGroups(db).length
}

/** Concert id → number of copies, for concerts in open groups (catalog badge). */
export function openDuplicateCounts(db: Db): Map<string, number> {
  const out = new Map<string, number>()
  for (const g of duplicateGroups(db)) for (const m of g.members) out.set(m.id, g.members.length)
  return out
}

/** The other copies of a concert, if it is in an open group ("Also in your collection"). */
export function duplicatesOf(db: Db, concertId: string): DuplicateMember[] {
  const g = duplicateGroups(db).find((x) => x.members.some((m) => m.id === concertId))
  return g ? g.members.filter((m) => m.id !== concertId) : []
}

/** Marks one copy preferred (clearing the others in its group); `preferred: false` clears it. */
export function setPreferred(db: Db, concertId: string, preferred: boolean): boolean {
  const row = db.prepare("SELECT dup_key FROM concert WHERE id = ?").get(concertId) as { dup_key: string | null } | undefined
  if (!row?.dup_key) return false
  transaction(db, () => {
    db.prepare("UPDATE concert SET is_preferred = 0 WHERE dup_key = ?").run(row.dup_key)
    if (preferred) db.prepare("UPDATE concert SET is_preferred = 1 WHERE id = ?").run(concertId)
  })
  return true
}

/** Clears the preferred copy of a group. */
export function clearPreferred(db: Db, dupKey: string): void {
  db.prepare("UPDATE concert SET is_preferred = 0 WHERE dup_key = ?").run(dupKey)
}

/** "Not duplicates": hides the group until a copy is added or removed. */
export function dismissGroup(db: Db, dupKey: string): boolean {
  const g = allGroups(db).find((x) => x.dupKey === dupKey)
  if (!g) return false
  db.prepare("INSERT OR IGNORE INTO duplicate_dismissal (id, dup_key, members_signature, dismissed_at) VALUES (?, ?, ?, ?)").run(randomUUID(), dupKey, signatureOf(g), nowIso())
  return true
}

export function undismissGroup(db: Db, dupKey: string): boolean {
  return db.prepare("DELETE FROM duplicate_dismissal WHERE dup_key = ?").run(dupKey).changes > 0
}

/** Keys of open groups (catalog `dups=only`). */
export function openDupKeys(db: Db): string[] {
  return duplicateGroups(db).map((g) => g.dupKey)
}

