// Merges the TVs' viewing files into the catalog (spec 003 research N6, contract "viewing file"):
// `viewing/<deviceId>.json` in the sync folder holds that TV's My list, progress, watched and "Start
// over" changes, each with its time. Newest wins per concert: against the catalog's own times and the
// owner's removals (viewing_removal). A per-device watermark (nas_device.merged_through) makes merging
// idempotent; the TVs drop changes up to it (manifest `merged`). Reads only the viewing folder.

import { applySongList } from "../collections/repo.ts"
import { parseSongListRecord } from "../collections/song-lists.ts"
import { applyPlaylistRecord, parsePlaylistRecord } from "../db/playlists.ts"
import { readdir, readFile } from "node:fs/promises"
import path from "node:path"
import type { Db } from "../db/connection.ts"
import { clearReason, clearReview, flagForReview, isFlagReason, reasonsOf } from "../db/chapter-review.ts"
import { stmt } from "../db/statements.ts"
import { recordRemoval, removedAt } from "../db/viewing-removal.ts"
import { parseSession, storeSession } from "../history/sessions.ts"

const DEVICE_ID = /^[A-Za-z0-9-]{8,64}$/

export type ViewingChange = {
  concertId: string
  kind: "list" | "progress" | "watched" | "clear" | "session" | "review" | "playlist" | "songlist"
  at: string
  inList?: boolean
  fileId?: string | null
  position?: number
  played?: number
  duration?: number | null
  watched?: boolean
  /** kind "session": one viewing (spec 007 contracts/viewing-sessions.md). */
  session?: unknown
  /** kind "review": flagged (true) or unflagged, with where playback was (spec 010). */
  review?: boolean
  song?: string | null
  /** kind "review": why ("chapters", "playback", "sound"…; none = "chapters"), and what the TV saw. */
  reason?: string | null
  detail?: string | null
  /** kind "playlist": the whole playlist as the TV has it, or its deletion (spec 011); concertId is the playlist id. */
  playlist?: unknown
  /** kind "songlist": a song list saved or deleted on the TV (spec 012 phase 2); concertId is its id. */
  songList?: unknown
}

export type MergeReport = {
  /** deviceId → newest change merged (goes into the manifest). */
  merged: Record<string, string>
  applied: number
  skipped: number
  /** New viewings stored (spec 007). */
  sessions: number
  /** Viewing files that couldn't be read (left alone). */
  badFiles: string[]
}

const isTime = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(v)
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null)

function parseChanges(raw: unknown): ViewingChange[] {
  if (!Array.isArray(raw)) return []
  return raw.filter(
    (c): c is ViewingChange =>
      c !== null && typeof c === "object" && typeof c.concertId === "string" && ["list", "progress", "watched", "clear", "session", "review", "playlist", "songlist"].includes(c.kind) && isTime(c.at),
  )
}

type ProgressRow = { updated_at: string; watched: number; watched_at: string | null }

/** Applies one change if it is newer than what the catalog has. Returns whether it changed anything. */
export function applyChange(db: Db, c: ViewingChange, device: string | null = null): boolean {
  if (c.kind === "session") return false
  if (c.kind === "playlist") {
    // Whole playlist, newest wins against the Mac's last change or deletion.
    const rec = parsePlaylistRecord(c.playlist)
    return rec !== null && rec.id === c.concertId.toLowerCase() && applyPlaylistRecord(db, rec)
  }
  if (c.kind === "songlist") {
    const rec = parseSongListRecord(c.songList)
    return rec !== null && rec.id === c.concertId && applySongList(db, rec)
  }
  const known = stmt(db, "SELECT 1 FROM concert WHERE id = ?").get(c.concertId)
  if (!known) return false

  if (c.kind === "review") {
    const reason = isFlagReason(c.reason) ? c.reason : null
    const row = stmt(db, "SELECT flagged_at, reasons FROM chapter_review WHERE concert_id = ?").get(c.concertId) as { flagged_at: string; reasons: string | null } | undefined
    if (c.review === false) {
      if (row && row.flagged_at >= c.at) return false
      if (reason) clearReason(db, c.concertId, reason, c.at)
      else clearReview(db, c.concertId, c.at)
      return row !== undefined
    }
    // An older change still adds a reason the flag doesn't have yet (another TV flagged it meanwhile).
    if (row && row.flagged_at >= c.at && reasonsOf(row.reasons).includes(reason ?? "chapters")) return false
    const cleared = removedAt(db, c.concertId, "review")
    if (cleared && cleared >= c.at) return false
    return flagForReview(
      db,
      c.concertId,
      { positionSeconds: num(c.position), song: typeof c.song === "string" ? c.song : null, device, reason, detail: typeof c.detail === "string" ? c.detail : null },
      c.at,
    )
  }

  if (c.kind === "list") {
    const entry = stmt(db, "SELECT added_at FROM watchlist_entry WHERE concert_id = ?").get(c.concertId) as { added_at: string } | undefined
    if (c.inList) {
      if (entry) return false
      const removed = removedAt(db, c.concertId, "list")
      if (removed && removed >= c.at) return false
      stmt(db, "INSERT INTO watchlist_entry (concert_id, added_at) VALUES (?, ?)").run(c.concertId, c.at)
      return true
    }
    if (entry && entry.added_at >= c.at) return false
    if (entry) stmt(db, "DELETE FROM watchlist_entry WHERE concert_id = ?").run(c.concertId)
    recordRemoval(db, c.concertId, "list", c.at)
    return entry !== undefined
  }

  const row = stmt(db, "SELECT updated_at, watched, watched_at FROM playback_progress WHERE concert_id = ?").get(c.concertId) as ProgressRow | undefined
  if (row && row.updated_at >= c.at) return false
  const removed = removedAt(db, c.concertId, "progress")
  if (removed && removed >= c.at) return false

  if (c.kind === "clear") {
    if (row) stmt(db, "DELETE FROM playback_progress WHERE concert_id = ?").run(c.concertId)
    recordRemoval(db, c.concertId, "progress", c.at)
    return row !== undefined
  }

  if (c.kind === "watched") {
    const watched = c.watched !== false
    if (row) {
      stmt(db, "UPDATE playback_progress SET watched = ?, watched_at = ?, updated_at = ? WHERE concert_id = ?").run(watched ? 1 : 0, watched ? (row.watched_at ?? c.at) : null, c.at, c.concertId)
    } else {
      stmt(
        db,
        "INSERT INTO playback_progress (concert_id, media_file_id, position_seconds, played_seconds, duration_seconds, watched, watched_at, updated_at) VALUES (?, NULL, 0, 0, NULL, ?, ?, ?)",
      ).run(c.concertId, watched ? 1 : 0, watched ? c.at : null, c.at)
    }
    return true
  }

  // progress
  const position = num(c.position)
  const played = num(c.played)
  if (position === null || played === null) return false
  const file = c.fileId ? stmt(db, "SELECT id FROM media_file WHERE id = ? AND concert_id = ?").get(c.fileId, c.concertId) : undefined
  // The TV applies the same rule as the Mac: below 90% a replay is a new viewing.
  const watched = c.watched === true
  const watchedAt = watched ? (row?.watched === 1 ? (row.watched_at ?? c.at) : c.at) : null
  stmt(
    db,
    `INSERT INTO playback_progress (concert_id, media_file_id, position_seconds, played_seconds, duration_seconds, watched, watched_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (concert_id) DO UPDATE SET media_file_id = excluded.media_file_id, position_seconds = excluded.position_seconds,
       played_seconds = excluded.played_seconds, duration_seconds = excluded.duration_seconds, watched = excluded.watched,
       watched_at = excluded.watched_at, updated_at = excluded.updated_at`,
  ).run(c.concertId, file && c.fileId ? c.fileId : null, position, played, num(c.duration), watched ? 1 : 0, watchedAt, c.at)
  return true
}

/** Merges every TV's viewing file in [folder]/viewing. Never throws for a bad file. */
export async function mergeViewing(db: Db, folder: string): Promise<MergeReport> {
  const report: MergeReport = { merged: {}, applied: 0, skipped: 0, sessions: 0, badFiles: [] }
  for (const row of stmt(db, "SELECT id, merged_through FROM nas_device WHERE merged_through IS NOT NULL").all() as { id: string; merged_through: string }[]) {
    report.merged[row.id] = row.merged_through
  }
  const dir = path.join(folder, "viewing")
  let names: string[]
  try {
    names = (await readdir(dir)).filter((n) => n.endsWith(".json") && !n.endsWith(".tmp"))
  } catch {
    return report
  }
  for (const name of names) {
    const deviceId = name.slice(0, -".json".length)
    if (!DEVICE_ID.test(deviceId)) continue
    let file: { format?: unknown; deviceId?: unknown; name?: unknown; changes?: unknown }
    try {
      file = JSON.parse(await readFile(path.join(dir, name), "utf8"))
    } catch {
      report.badFiles.push(name)
      continue
    }
    if (file.format !== 1 || file.deviceId !== deviceId) {
      report.badFiles.push(name)
      continue
    }
    const device = stmt(db, "SELECT merged_through FROM nas_device WHERE id = ?").get(deviceId) as { merged_through: string | null } | undefined
    const watermark = device?.merged_through ?? ""
    const changes = parseChanges(file.changes).filter((c) => c.at > watermark).sort((a, b) => a.at.localeCompare(b.at))
    if (changes.length === 0) continue
    db.exec("BEGIN")
    try {
      for (const c of changes) {
        if (c.kind === "session") {
          // History is kept whole: stored once per id, outside the newest-wins rules.
          const session = parseSession(c.session)
          if (session && storeSession(db, deviceId, session, "nas")) report.sessions++
          else report.skipped++
        } else if (applyChange(db, c, typeof file.name === "string" ? file.name : null)) report.applied++
        else report.skipped++
      }
      const newest = changes[changes.length - 1].at
      const label = typeof file.name === "string" && file.name.trim() ? file.name.trim().slice(0, 60) : deviceId
      stmt(
        db,
        `INSERT INTO nas_device (id, name, merged_through, last_change_at) VALUES (?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET name = excluded.name, merged_through = excluded.merged_through, last_change_at = excluded.last_change_at`,
      ).run(deviceId, label, newest, newest)
      db.exec("COMMIT")
      report.merged[deviceId] = newest
    } catch (e) {
      db.exec("ROLLBACK")
      throw e
    }
  }
  return report
}
