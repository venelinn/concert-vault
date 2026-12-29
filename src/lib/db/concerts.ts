// Concert write helper (data-model.md `concert`). Every write recomputes the derived columns
// (`search_text`, `sort_date`, `sort_artist`, `artist_key`, `dup_key`) from the effective values,
// and resets `is_preferred` when `dup_key` changes (research R10).

import { randomUUID } from "node:crypto"
import { artistKey, dupKey } from "../duplicates/keys.ts"
import { sortDate } from "../parse/date.ts"
import { normalizeText, sortKeyArtist } from "../search/normalize.ts"
import { nowIso, type Db } from "./connection.ts"
import { stmt } from "./statements.ts"
import type { FileQuality } from "../scan/quality.ts"
import { parsePerformers } from "../various.ts"

export type ConcertKind = "folder" | "file"
export type MediaType = "audio" | "video"
export type ConcertStatus = "present" | "missing"
export type CorrectableField = "artist" | "date" | "venue" | "city"
export const CORRECTABLE_FIELDS: readonly CorrectableField[] = ["artist", "date", "venue", "city"]
/** Fields the owner may save empty on purpose (stored as ""), hiding a wrong scanned value. */
export const CLEARABLE_FIELDS: readonly CorrectableField[] = ["venue", "city"]

/** What a catalog item is besides a concert recording (null). */
export type ContentType = "film" | "clip" | "home" | null
export const isContentType = (value: unknown): value is ContentType => value === null || value === "film" || value === "clip" || value === "home"

export type ConcertRow = {
  id: string
  source_id: string
  rel_path: string
  kind: ConcertKind
  scanned_artist: string | null
  scanned_date: string | null
  scanned_venue: string | null
  scanned_city: string | null
  artist_override: string | null
  date_override: string | null
  venue_override: string | null
  city_override: string | null
  format: string
  media_type: MediaType
  total_bytes: number
  duration_seconds: number | null
  notes: string
  notes_updated_at: string | null
  status: ConcertStatus
  is_preferred: number
  poster_artwork_id: string | null
  backdrop_artwork_id: string | null
  added_at: string
  scanned_at: string
  search_text: string
  sort_date: string | null
  sort_artist: string | null
  artist_key: string | null
  dup_key: string | null
  quality: string | null
  title: string | null
  plot: string | null
  match_provider: string | null
  match_id: string | null
  match_pinned: number
  /** JSON array of performer names (multi-artist events), null otherwise. */
  performers: string | null
  /** "film": a documentary or movie; "clip": one song or a short excerpt (null = a concert recording). */
  content_type: ContentType
  type_by_owner: number
}

export type MediaFileRow = {
  id: string
  concert_id: string
  rel_path: string
  format: string
  bytes: number
  duration_seconds: number | null
  width: number | null
  height: number | null
  video_codec: string | null
  video_bit_depth: number | null
  frame_rate: number | null
  hdr: string | null
  audio_codec: string | null
  audio_profile: string | null
  audio_channels: number | null
  sample_rate: number | null
  bit_depth: number | null
  bitrate: number | null
  lossless: number
  /** JSON array of chapters (setlist), null when the file has none. */
  chapters: string | null
}

/** Fields a sync owns (data-model.md "State transitions"). */
export type ScannedFields = {
  kind: ConcertKind
  scanned_artist: string | null
  scanned_date: string | null
  scanned_venue: string | null
  scanned_city: string | null
  format: string
  media_type: MediaType
  total_bytes: number
  duration_seconds: number | null
  /** JSON of ConcertQuality (research R16). */
  quality: string | null
}

/** The show title people see: the owner's "Venue / show" correction wins over the title read from the
 *  files or matched online (a cleared venue, "", doesn't count). SQL form for queries aliasing `c`. */
export const TITLE_SQL = "COALESCE(NULLIF(TRIM(c.venue_override), ''), c.title)"

export function effectiveTitle(row: Pick<ConcertRow, "title" | "venue_override">): string | null {
  return row.venue_override?.trim() || row.title
}

export type Effective = { artist: string | null; date: string | null; venue: string | null; city: string | null }

export function effective(row: Pick<ConcertRow, `${CorrectableField}_override` | `scanned_${CorrectableField}`>): Effective {
  return {
    artist: row.artist_override ?? row.scanned_artist,
    date: row.date_override ?? row.scanned_date,
    // An empty override means the owner cleared the field on purpose (see CLEARABLE_FIELDS).
    venue: (row.venue_override ?? row.scanned_venue) || null,
    city: (row.city_override ?? row.scanned_city) || null,
  }
}

function derived(row: ConcertRow) {
  const e = effective(row)
  const key = artistKey(e.artist)
  const searchParts = [e.artist, row.title, e.venue, e.city, ...parsePerformers(row.performers ?? null), row.notes].filter((v): v is string => Boolean(v && v.trim()))
  return {
    search_text: normalizeText(searchParts.join(" ")),
    sort_date: sortDate(e.date),
    sort_artist: sortKeyArtist(e.artist),
    artist_key: key,
    dup_key: dupKey(key, e.date, effectiveTitle(row) ?? e.venue),
  }
}

export function getConcert(db: Db, id: string): ConcertRow | undefined {
  return stmt(db, "SELECT * FROM concert WHERE id = ?").get(id) as ConcertRow | undefined
}

export function findConcert(db: Db, sourceId: string, relPath: string): ConcertRow | undefined {
  return stmt(db, "SELECT * FROM concert WHERE source_id = ? AND rel_path = ?").get(sourceId, relPath) as
    | ConcertRow
    | undefined
}

export function listMediaFiles(db: Db, concertId: string): MediaFileRow[] {
  return stmt(db, "SELECT * FROM media_file WHERE concert_id = ? ORDER BY rel_path").all(concertId) as MediaFileRow[]
}

/** Bumped when derived columns change meaning; older rows are recomputed once (PRAGMA user_version). */
const DERIVED_VERSION = 3

/** Recomputes every concert's derived columns once after an upgrade (e.g. titles added to search). */
export function ensureDerivedUpToDate(db: Db): void {
  const { user_version } = db.prepare("PRAGMA user_version").get() as { user_version: number }
  if (user_version >= DERIVED_VERSION) return
  const ids = db.prepare("SELECT id FROM concert").all() as { id: string }[]
  db.exec("BEGIN IMMEDIATE")
  try {
    for (const { id } of ids) recomputeDerived(db, id)
    db.exec(`PRAGMA user_version = ${DERIVED_VERSION}`)
    db.exec("COMMIT")
  } catch (error) {
    db.exec("ROLLBACK")
    throw error
  }
}

/** Recomputes derived columns for one concert from its stored values. */
export function recomputeDerived(db: Db, id: string): void {
  const row = getConcert(db, id)
  if (!row) return
  const d = derived(row)
  const resetPreferred = d.dup_key !== row.dup_key
  stmt(
    db,
    `UPDATE concert SET search_text = :search_text, sort_date = :sort_date, sort_artist = :sort_artist,
       artist_key = :artist_key, dup_key = :dup_key,
       is_preferred = CASE WHEN :reset = 1 THEN 0 ELSE is_preferred END
     WHERE id = :id`,
  ).run({ ...d, reset: resetPreferred ? 1 : 0, id })
}

export function insertConcert(
  db: Db,
  input: ScannedFields & { source_id: string; rel_path: string; now?: string },
): string {
  const id = randomUUID()
  const now = input.now ?? nowIso()
  stmt(
    db,
    `INSERT INTO concert (id, source_id, rel_path, kind, scanned_artist, scanned_date, scanned_venue, scanned_city,
       format, media_type, total_bytes, duration_seconds, quality, notes, status, is_preferred, added_at, scanned_at, search_text, content_type)
     VALUES (:id, :source_id, :rel_path, :kind, :scanned_artist, :scanned_date, :scanned_venue, :scanned_city,
       :format, :media_type, :total_bytes, :duration_seconds, :quality, '', 'present', 0, :now, :now, '',
       -- spec 018: a new item in a Home videos folder is a home video
       CASE WHEN (SELECT home_videos FROM source WHERE id = :source_id) = 1 THEN 'home' END)`,
  ).run({
    id,
    source_id: input.source_id,
    rel_path: input.rel_path,
    kind: input.kind,
    scanned_artist: input.scanned_artist,
    scanned_date: input.scanned_date,
    scanned_venue: input.scanned_venue,
    scanned_city: input.scanned_city,
    format: input.format,
    media_type: input.media_type,
    total_bytes: input.total_bytes,
    duration_seconds: input.duration_seconds,
    quality: input.quality,
    now,
  })
  recomputeDerived(db, id)
  return id
}

/** Writes only the scan-owned fields; overrides, notes, added_at and choices are untouched (FR-009). */
export function updateScanned(db: Db, id: string, fields: ScannedFields, now = nowIso()): void {
  stmt(
    db,
    `UPDATE concert SET kind = :kind, scanned_artist = :scanned_artist, scanned_date = :scanned_date,
       scanned_venue = :scanned_venue, scanned_city = :scanned_city, format = :format, media_type = :media_type,
       total_bytes = :total_bytes, duration_seconds = :duration_seconds, quality = :quality, status = 'present', scanned_at = :now
     WHERE id = :id`,
  ).run({ ...fields, now, id })
  recomputeDerived(db, id)
}

/** Saves who played at a multi-artist event (an empty list clears it). */
export function setPerformers(db: Db, id: string, names: string[]): void {
  const list = parsePerformers(names)
  stmt(db, "UPDATE concert SET performers = ? WHERE id = ?").run(list.length ? JSON.stringify(list) : null, id)
  recomputeDerived(db, id)
}

/**
 * The owner marks a concert as a documentary / movie, a clip or a home video, or back to a concert
 * recording (null). Their pick then wins over the source's Home videos switch (spec 018).
 */
export function setContentType(db: Db, id: string, type: ContentType): void {
  stmt(db, "UPDATE concert SET content_type = ?, type_by_owner = 1 WHERE id = ?").run(type, id)
}

/** Sets or clears owner corrections (FR-021). Empty strings clear (revert) a field. */
export function setOverrides(db: Db, id: string, partial: Partial<Record<CorrectableField, string | null>>): void {
  for (const [field, raw] of Object.entries(partial) as [CorrectableField, string | null | undefined][]) {
    if (raw === undefined) continue
    if (!CORRECTABLE_FIELDS.includes(field)) throw new Error(`Unknown field: ${field}`)
    // "" keeps a cleared field empty (venue/city only); otherwise blank means no correction.
    const value = raw === null ? null : raw.trim() || (raw === "" && CLEARABLE_FIELDS.includes(field) ? "" : null)
    stmt(db, `UPDATE concert SET ${field}_override = ? WHERE id = ?`).run(value, id)
  }
  recomputeDerived(db, id)
}

export function setNotes(db: Db, id: string, notes: string, now = nowIso()): void {
  stmt(db, "UPDATE concert SET notes = ?, notes_updated_at = ? WHERE id = ?").run(notes, now, id)
  recomputeDerived(db, id)
}

export function replaceMediaFiles(
  db: Db,
  concertId: string,
  files: { rel_path: string; format: string; bytes: number; duration_seconds: number | null; quality?: FileQuality }[],
): void {
  // A file keeps its id while its path stays the same: playback progress, playlist songs and the TVs'
  // resume points refer to it (a new id on every scan lost every resume point, 2026-12-23).
  const known = new Map(
    (stmt(db, "SELECT id, rel_path FROM media_file WHERE concert_id = ?").all(concertId) as { id: string; rel_path: string }[]).map((r) => [r.rel_path, r.id]),
  )
  const keep = new Set(files.map((f) => f.rel_path))
  for (const [relPath, id] of known) if (!keep.has(relPath)) stmt(db, "DELETE FROM media_file WHERE id = ?").run(id)
  const upsert = stmt(
    db,
    `INSERT INTO media_file (id, concert_id, rel_path, format, bytes, duration_seconds, width, height, video_codec,
       video_bit_depth, frame_rate, hdr, audio_codec, audio_profile, audio_channels, sample_rate, bit_depth, bitrate, lossless, chapters)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET rel_path = excluded.rel_path, format = excluded.format, bytes = excluded.bytes,
       duration_seconds = excluded.duration_seconds, width = excluded.width, height = excluded.height,
       video_codec = excluded.video_codec, video_bit_depth = excluded.video_bit_depth, frame_rate = excluded.frame_rate,
       hdr = excluded.hdr, audio_codec = excluded.audio_codec, audio_profile = excluded.audio_profile,
       audio_channels = excluded.audio_channels, sample_rate = excluded.sample_rate, bit_depth = excluded.bit_depth,
       bitrate = excluded.bitrate, lossless = excluded.lossless, chapters = excluded.chapters`,
  )
  for (const f of files) {
    const q = f.quality
    upsert.run(
      known.get(f.rel_path) ?? randomUUID(), concertId, f.rel_path, f.format, f.bytes, f.duration_seconds,
      q?.width ?? null, q?.height ?? null, q?.videoCodec ?? null, q?.videoBitDepth ?? null, q?.frameRate ?? null,
      q?.hdr ?? null, q?.audioCodec ?? null, q?.audioProfile ?? null, q?.audioChannels ?? null, q?.sampleRate ?? null,
      q?.bitDepth ?? null, q?.bitrate ?? null, q?.lossless ? 1 : 0, q?.chapters?.length ? JSON.stringify(q.chapters) : null,
    )
  }
}
