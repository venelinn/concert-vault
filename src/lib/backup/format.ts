// Backup file format version 1 (contracts/export-format.md). The body is one array of rows per
// table, generated from src/lib/db/schema.ts, so it is complete by construction and maps 1:1 onto
// the Postgres tables (research R14). Sync history is not exported; neither is the TMDb key.

import { TABLES, type Column, type Table } from "../db/schema.ts"

export const FORMAT_VERSION = 1
export const APP = "concert-vault"

/** Exported tables, in dependency order (parents before children). */
export const EXPORTED_TABLES = ["setting", "source", "artist_lookup", "band_member", "concert", "media_file", "concert_extra", "artwork", "sidecar_file", "duplicate_dismissal", "artist_merge_dismissal", "watchlist_entry", "playback_progress", "watch_session", "watch_session_song", "chapter_review", "missing_ignore", "concert_join", "playlist", "playlist_item", "concert_series", "collection_choice", "collection_order", "song_list", "show", "show_episode", "show_artwork"] as const
export type ExportedTable = (typeof EXPORTED_TABLES)[number]

/** Tables added after format 1 shipped: older backups without them import as empty (spec 002 research T11). */
export const OPTIONAL_TABLES: readonly ExportedTable[] = ["watchlist_entry", "playback_progress", "watch_session", "watch_session_song", "chapter_review", "playlist", "playlist_item", "concert_series", "collection_choice", "collection_order", "song_list", "show", "show_episode", "show_artwork", "concert_extra", "missing_ignore", "concert_join", "band_member"]

/** Settings that never leave the machine. */
export const SECRET_SETTINGS = ["tmdb_api_key", "fanart_api_key", "tv_access", "nas_publish", "nas_sync_folder"]

export type BackupRow = Record<string, string | number | boolean | null | object>
export type BackupFile = {
  formatVersion: number
  app: string
  exportedAt: string
  tables: Record<ExportedTable, BackupRow[]>
}

export function tableDef(name: string): Table {
  const t = TABLES.find((x) => x.name === name)
  if (!t) throw new Error(`Unknown table ${name}`)
  return t
}

/** SQLite value → JSON value (booleans as true/false, JSON columns parsed). */
export function toJsonValue(c: Column, v: unknown): BackupRow[string] {
  if (v === null || v === undefined) return null
  if (c.type === "bool") return Number(v) === 1
  if (c.type === "json") {
    try {
      return JSON.parse(String(v)) as object
    } catch {
      return String(v)
    }
  }
  if (c.type === "integer" || c.type === "real") return Number(v)
  return String(v)
}

/** JSON value → SQLite value. */
export function toSqliteValue(c: Column, v: unknown): string | number | null {
  if (v === null || v === undefined) return null
  if (c.type === "bool") return v === true ? 1 : 0
  if (c.type === "json") return JSON.stringify(v)
  if (c.type === "integer" || c.type === "real") return Number(v)
  return String(v)
}
