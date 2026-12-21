// Playlists (spec 011): named lists of whole concerts and single songs, in order. Owner viewing data:
// changes are allowed in production too (constitution 3.10.0), they're in backups and wiped from the
// published copy. A song is kept as the file it's in, its song key, its title and start as saved, so
// it can be found again after the chapters are fixed (FR-002).

import { randomUUID } from "node:crypto"
import { nowIso, transaction, type Db } from "./connection.ts"
import { stmt } from "./statements.ts"
import { isSongItem as isSong, itemKey, type PlaylistItemInput } from "../playlists/item-key.ts"

export { itemKey, type PlaylistItemInput }

export const NAME_MAX = 80
export const DESCRIPTION_MAX = 500
export const ITEMS_MAX = 500

export type PlaylistItem = Required<PlaylistItemInput> & { addedAt: string }

export type Playlist = {
  id: string
  name: string
  description: string | null
  createdAt: string
  updatedAt: string
  items: PlaylistItem[]
}

export type PlaylistSummary = Omit<Playlist, "items"> & {
  count: number
  /** Total length: concerts by their length, songs by theirs as saved. */
  seconds: number
  /** The first four distinct concerts, for the cover (FR-004). */
  coverIds: string[]
}

/** A whole playlist as a TV or the API sends it (replace, newest wins). */
export type PlaylistRecord = {
  id: string
  name: string
  description?: string | null
  updatedAt: string
  /** Set when the playlist was deleted. */
  deletedAt?: string | null
  createdAt?: string | null
  items: (PlaylistItemInput & { addedAt?: string | null })[]
}

type Row = { id: string; name: string; description: string | null; created_at: string; updated_at: string; deleted_at: string | null }
type ItemRow = {
  concert_id: string
  media_file_id: string | null
  song_key: string | null
  song_title: string | null
  song_start: number | null
  song_seconds: number | null
  added_at: string
}

/** Runs [fn] in a transaction, or as part of the caller's (the TV merge runs one per file). */
const tx = (db: Db, fn: () => void) => (db.isTransaction ? fn() : transaction(db, fn))

export const cleanName = (name: string) => name.replace(/\s+/g, " ").trim().slice(0, NAME_MAX)
const cleanDescription = (d: string | null | undefined) => {
  const v = (d ?? "").trim().slice(0, DESCRIPTION_MAX)
  return v || null
}

function toItem(r: ItemRow): PlaylistItem {
  return {
    concertId: r.concert_id,
    fileId: r.media_file_id,
    songKey: r.song_key,
    title: r.song_title,
    start: r.song_start,
    seconds: r.song_seconds,
    addedAt: r.added_at,
  }
}

function itemsOf(db: Db, id: string): PlaylistItem[] {
  const rows = stmt(
    db,
    "SELECT concert_id, media_file_id, song_key, song_title, song_start, song_seconds, added_at FROM playlist_item WHERE playlist_id = ? ORDER BY position",
  ).all(id) as ItemRow[]
  return rows.map(toItem)
}

function row(db: Db, id: string): Row | undefined {
  return stmt(db, "SELECT * FROM playlist WHERE id = ?").get(id) as Row | undefined
}

/** A live (not deleted) playlist with its items, or null. */
export function getPlaylist(db: Db, id: string): Playlist | null {
  const r = row(db, id)
  if (!r || r.deleted_at) return null
  return { id: r.id, name: r.name, description: r.description, createdAt: r.created_at, updatedAt: r.updated_at, items: itemsOf(db, id) }
}

/** Every live playlist, most recently changed first. */
export function listPlaylists(db: Db): PlaylistSummary[] {
  const rows = stmt(db, "SELECT * FROM playlist WHERE deleted_at IS NULL ORDER BY updated_at DESC, id").all() as Row[]
  const length = stmt(db, "SELECT duration_seconds FROM concert WHERE id = ?")
  return rows.map((r) => {
    const items = itemsOf(db, r.id)
    let seconds = 0
    for (const i of items) {
      seconds += isSong(i) ? (i.seconds ?? 0) : ((length.get(i.concertId) as { duration_seconds: number | null } | undefined)?.duration_seconds ?? 0)
    }
    return {
      id: r.id,
      name: r.name,
      description: r.description,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      count: items.length,
      seconds,
      coverIds: [...new Set(items.map((i) => i.concertId))].slice(0, 4),
    }
  })
}

/** Every playlist row including deleted ones, for the NAS snapshot (TVs then drop deleted ones too). */
export function allPlaylistRecords(db: Db): PlaylistRecord[] {
  const rows = stmt(db, "SELECT * FROM playlist ORDER BY updated_at DESC, id").all() as Row[]
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    deletedAt: r.deleted_at,
    items: r.deleted_at ? [] : itemsOf(db, r.id),
  }))
}

function writeItems(db: Db, id: string, items: (PlaylistItemInput & { addedAt?: string | null })[], at: string): void {
  stmt(db, "DELETE FROM playlist_item WHERE playlist_id = ?").run(id)
  const known = stmt(db, "SELECT 1 FROM concert WHERE id = ?")
  const insert = stmt(
    db,
    `INSERT INTO playlist_item (playlist_id, position, concert_id, media_file_id, song_key, song_title, song_start, song_seconds, added_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
  const seen = new Set<string>()
  let position = 0
  for (const i of items) {
    if (position >= ITEMS_MAX) break
    const key = itemKey(i)
    if (seen.has(key) || !known.get(i.concertId)) continue
    seen.add(key)
    const song = isSong(i)
    insert.run(
      id,
      position++,
      i.concertId,
      song ? (i.fileId ?? null) : null,
      song ? (i.songKey ?? null) : null,
      song ? (i.title ?? null) : null,
      song ? (i.start ?? null) : null,
      song ? (i.seconds ?? null) : null,
      i.addedAt ?? at,
    )
  }
}

function touch(db: Db, id: string, at: string): void {
  stmt(db, "UPDATE playlist SET updated_at = ? WHERE id = ?").run(at, id)
}

/** A new, empty playlist (or with [first] in it). Returns its id. */
export function createPlaylist(db: Db, name: string, description?: string | null, first?: PlaylistItemInput, at = nowIso(), id: string = randomUUID()): string {
  const clean = cleanName(name)
  if (!clean) throw new Error("Playlist name is empty")
  tx(db, () => {
    stmt(db, "INSERT INTO playlist (id, name, description, created_at, updated_at, deleted_at) VALUES (?, ?, ?, ?, ?, NULL)").run(id, clean, cleanDescription(description), at, at)
    if (first) writeItems(db, id, [first], at)
  })
  return id
}

/** Renames and/or changes the description. False when the playlist doesn't exist (or was deleted). */
export function updatePlaylist(db: Db, id: string, change: { name?: string; description?: string | null }, at = nowIso()): boolean {
  const current = getPlaylist(db, id)
  if (!current) return false
  const name = change.name === undefined ? current.name : cleanName(change.name)
  if (!name) return false
  const description = change.description === undefined ? current.description : cleanDescription(change.description)
  stmt(db, "UPDATE playlist SET name = ?, description = ?, updated_at = ? WHERE id = ?").run(name, description, at, id)
  return true
}

/** Deletes the playlist everywhere (FR-006): the row stays, marked, so older TV copies lose. */
export function deletePlaylist(db: Db, id: string, at = nowIso()): void {
  tx(db, () => {
    stmt(db, "DELETE FROM playlist_item WHERE playlist_id = ?").run(id)
    stmt(db, "UPDATE playlist SET deleted_at = ?, updated_at = ? WHERE id = ?").run(at, at, id)
  })
}

/** Adds an entry at the end. Already there, unknown playlist or concert: false. */
export function addItem(db: Db, id: string, item: PlaylistItemInput, at = nowIso()): boolean {
  const current = getPlaylist(db, id)
  if (!current || current.items.length >= ITEMS_MAX) return false
  if (current.items.some((i) => itemKey(i) === itemKey(item))) return false
  if (!stmt(db, "SELECT 1 FROM concert WHERE id = ?").get(item.concertId)) return false
  tx(db, () => {
    writeItems(db, id, [...current.items, { ...item, addedAt: at }], at)
    touch(db, id, at)
  })
  return true
}

/** Removes the entry matching [item] (same concert, or same song). */
export function removeItem(db: Db, id: string, item: PlaylistItemInput, at = nowIso()): boolean {
  const current = getPlaylist(db, id)
  if (!current) return false
  const key = itemKey(item)
  const rest = current.items.filter((i) => itemKey(i) !== key)
  if (rest.length === current.items.length) return false
  tx(db, () => {
    writeItems(db, id, rest, at)
    touch(db, id, at)
  })
  return true
}

/** Moves the entry at [from] to [to] (0-based positions). */
export function moveItem(db: Db, id: string, from: number, to: number, at = nowIso()): boolean {
  const current = getPlaylist(db, id)
  if (!current) return false
  const items = [...current.items]
  if (from < 0 || from >= items.length || to < 0 || to >= items.length || from === to) return false
  const [moved] = items.splice(from, 1)
  items.splice(to, 0, moved)
  tx(db, () => {
    writeItems(db, id, items, at)
    touch(db, id, at)
  })
  return true
}

/**
 * Applies a whole playlist from a TV or the API (FR-009): created, replaced or deleted when it's newer
 * than what the Mac has (its last change or deletion). Returns whether anything changed.
 */
export function applyPlaylistRecord(db: Db, rec: PlaylistRecord): boolean {
  const current = row(db, rec.id)
  const at = rec.deletedAt ?? rec.updatedAt
  if (current) {
    const newest = current.deleted_at && current.deleted_at > current.updated_at ? current.deleted_at : current.updated_at
    if (newest >= at) return false
  }
  if (rec.deletedAt) {
    if (!current) {
      stmt(db, "INSERT INTO playlist (id, name, description, created_at, updated_at, deleted_at) VALUES (?, ?, NULL, ?, ?, ?)").run(rec.id, cleanName(rec.name) || "-", at, at, at)
    } else {
      deletePlaylist(db, rec.id, at)
    }
    return true
  }
  const name = cleanName(rec.name)
  if (!name) return false
  tx(db, () => {
    if (current) {
      stmt(db, "UPDATE playlist SET name = ?, description = ?, updated_at = ?, deleted_at = NULL WHERE id = ?").run(name, cleanDescription(rec.description), rec.updatedAt, rec.id)
    } else {
      stmt(db, "INSERT INTO playlist (id, name, description, created_at, updated_at, deleted_at) VALUES (?, ?, ?, ?, ?, NULL)").run(
        rec.id,
        name,
        cleanDescription(rec.description),
        rec.createdAt ?? rec.updatedAt,
        rec.updatedAt,
      )
    }
    writeItems(db, rec.id, rec.items, rec.updatedAt)
  })
  return true
}

/** For a concert page's "Save to playlist": each playlist, and which of this concert's entries it has. */
export function playlistsFor(db: Db, concertId: string): { id: string; name: string; keys: string[] }[] {
  return listPlaylists(db).map((p) => ({
    id: p.id,
    name: p.name,
    keys: itemsOf(db, p.id).filter((i) => i.concertId === concertId).map(itemKey),
  }))
}

/** Parses a playlist record sent by a TV or over the API; null when it isn't one. */
export function parsePlaylistRecord(value: unknown): PlaylistRecord | null {
  if (!value || typeof value !== "object") return null
  const v = value as Record<string, unknown>
  const str = (x: unknown) => (typeof x === "string" ? x : null)
  const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null)
  const id = str(v.id)
  const updatedAt = str(v.updatedAt)
  if (!id || !/^[0-9a-f-]{36}$/i.test(id) || !updatedAt) return null
  const items = Array.isArray(v.items) ? v.items : []
  const parsed: PlaylistRecord["items"] = []
  for (const raw of items.slice(0, ITEMS_MAX)) {
    if (!raw || typeof raw !== "object") continue
    const i = raw as Record<string, unknown>
    const concertId = str(i.concertId)
    if (!concertId) continue
    parsed.push({ concertId, fileId: str(i.fileId), songKey: str(i.songKey), title: str(i.title), start: num(i.start), seconds: num(i.seconds), addedAt: str(i.addedAt) })
  }
  return {
    id: id.toLowerCase(),
    name: str(v.name) ?? "",
    description: str(v.description),
    createdAt: str(v.createdAt),
    updatedAt,
    deletedAt: str(v.deletedAt),
    items: parsed,
  }
}
