// Owner settings (data-model.md `setting.key`, `setting.value` stored as JSON).

import { nowIso, type Db } from "./connection.ts"
import { stmt } from "./statements.ts"

export type Settings = {
  online_artwork: boolean
  default_view: "grid" | "list"
  /** The owner's TMDb v3 API key. Stored locally only; never exported. */
  tmdb_api_key: string
  fetch_concert_covers: boolean
  /** The owner's fanart.tv personal API key. Stored locally only; never exported. */
  fanart_api_key: string
  /** Paired TVs may use the TV API over the local network (spec 002 FR-006). Off by default; never exported. */
  tv_access: boolean
  /** Publish the TV snapshot to the NAS (spec 003 FR-001). Off by default; never exported. */
  nas_publish: boolean
  /** Absolute path on the Mac of the NAS sync folder, inside an SMB mount (spec 003). Never exported. */
  nas_sync_folder: string
}

export const DEFAULT_SETTINGS: Settings = { online_artwork: false, default_view: "grid", tmdb_api_key: "", fetch_concert_covers: true, fanart_api_key: "", tv_access: false, nas_publish: false, nas_sync_folder: "" }

const VALIDATORS: { [K in keyof Settings]: (v: unknown) => v is Settings[K] } = {
  online_artwork: (v): v is boolean => typeof v === "boolean",
  default_view: (v): v is "grid" | "list" => v === "grid" || v === "list",
  tmdb_api_key: (v): v is string => typeof v === "string" && v.length <= 200 && /^[\w.-]*$/.test(v),
  fetch_concert_covers: (v): v is boolean => typeof v === "boolean",
  fanart_api_key: (v): v is string => typeof v === "string" && /^[0-9a-f]{0,64}$/i.test(v),
  tv_access: (v): v is boolean => typeof v === "boolean",
  nas_publish: (v): v is boolean => typeof v === "boolean",
  nas_sync_folder: (v): v is string => typeof v === "string" && v.length <= 500 && (v === "" || v.startsWith("/")),
}

export function isSettingKey(key: string): key is keyof Settings {
  return key in VALIDATORS
}

export function getSettings(db: Db): Settings {
  const rows = stmt(db, "SELECT key, value FROM setting").all() as { key: string; value: string }[]
  const settings: Settings = { ...DEFAULT_SETTINGS }
  for (const row of rows) {
    if (!isSettingKey(row.key)) continue
    try {
      const parsed: unknown = JSON.parse(row.value)
      if (VALIDATORS[row.key](parsed)) (settings as Record<string, unknown>)[row.key] = parsed
    } catch {
      // Ignore a corrupt value and keep the default.
    }
  }
  return settings
}

export function saveSetting<K extends keyof Settings>(db: Db, key: K, value: Settings[K]): void {
  if (!VALIDATORS[key](value)) throw new Error(`Invalid value for setting ${key}`)
  stmt(
    db,
    `INSERT INTO setting (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  ).run(key, JSON.stringify(value), nowIso())
}
