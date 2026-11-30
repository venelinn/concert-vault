// JSON export (FR-029–FR-031): every record with its UUID, readable in a text editor.

import type { Db } from "../db/connection.ts"
import { APP, EXPORTED_TABLES, FORMAT_VERSION, SECRET_SETTINGS, tableDef, toJsonValue, type BackupFile, type BackupRow } from "./format.ts"

export function readTableRows(db: Db, table: string): Record<string, unknown>[] {
  const t = tableDef(table)
  const order = t.columns.find((c) => c.primaryKey)?.name ?? t.columns[0].name
  const rows = db.prepare(`SELECT ${t.columns.map((c) => c.name).join(", ")} FROM ${table} ORDER BY ${order}`).all() as Record<string, unknown>[]
  return table === "setting" ? rows.filter((r) => !SECRET_SETTINGS.includes(String(r.key))) : rows
}

export function exportCatalog(db: Db, now = new Date().toISOString()): BackupFile {
  const tables = {} as BackupFile["tables"]
  for (const name of EXPORTED_TABLES) {
    const t = tableDef(name)
    tables[name] = readTableRows(db, name).map((r) => {
      const out: BackupRow = {}
      for (const c of t.columns) out[c.name] = toJsonValue(c, r[c.name])
      return out
    })
  }
  return { formatVersion: FORMAT_VERSION, app: APP, exportedAt: now, tables }
}

export function exportCatalogJson(db: Db, now?: string): string {
  return `${JSON.stringify(exportCatalog(db, now), null, 2)}\n`
}
