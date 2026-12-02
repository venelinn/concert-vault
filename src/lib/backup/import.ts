// JSON import (FR-030, FR-031): validates the whole file first; on `confirm` replaces the catalog in
// one transaction, keeping every id. A rejected file changes nothing.

import path from "node:path"
import { transaction, type Db } from "../db/connection.ts"
import { isValidConcertDate } from "../parse/date.ts"
import { pathsOverlap } from "../sources/paths.ts"
import { APP, EXPORTED_TABLES, FORMAT_VERSION, OPTIONAL_TABLES, SECRET_SETTINGS, tableDef, toSqliteValue, type BackupFile, type BackupRow, type ExportedTable } from "./format.ts"

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_NOTES = 100_000

export type ImportProblem = { code: string; table?: string; detail?: string }
export type ImportSummary = { sources: number; concerts: number; notes: number; artwork: number; offlineSourcePaths: string[] }
export type ImportResult = { ok: true; summary: ImportSummary; imported: boolean } | { ok: false; problems: ImportProblem[] }

function isRelative(p: unknown): boolean {
  return typeof p === "string" && p.length > 0 && !p.startsWith("/") && !p.split("/").includes("..")
}

/** All contracts/export-format.md rules. Returns every problem found (capped at 50). */
export function validateBackup(input: unknown): { file: BackupFile | null; problems: ImportProblem[] } {
  const problems: ImportProblem[] = []
  const add = (p: ImportProblem) => problems.length < 50 && problems.push(p)
  if (!input || typeof input !== "object") return { file: null, problems: [{ code: "notBackup" }] }
  const f = input as Partial<BackupFile>
  if (f.app !== APP || !f.tables || typeof f.tables !== "object") return { file: null, problems: [{ code: "notBackup" }] }
  if (f.formatVersion !== FORMAT_VERSION) return { file: null, problems: [{ code: "unknownVersion", detail: String(f.formatVersion) }] }

  const tables = f.tables as Record<string, unknown>
  for (const name of EXPORTED_TABLES) {
    if (tables[name] === undefined && OPTIONAL_TABLES.includes(name)) tables[name] = []
    else if (!Array.isArray(tables[name])) add({ code: "missingTable", table: name })
  }
  if (problems.length) return { file: null, problems }
  const rows = tables as Record<ExportedTable, BackupRow[]>

  // Shape and column types.
  for (const name of EXPORTED_TABLES) {
    const t = tableDef(name)
    const known = new Set(t.columns.map((c) => c.name))
    for (const r of rows[name]) {
      if (!r || typeof r !== "object") {
        add({ code: "badRow", table: name })
        continue
      }
      for (const k of Object.keys(r)) if (!known.has(k)) add({ code: "unknownColumn", table: name, detail: k })
      for (const c of t.columns) {
        const v = r[c.name]
        if (v === null || v === undefined) {
          if (!c.nullable && c.default === undefined) add({ code: "missingValue", table: name, detail: c.name })
          continue
        }
        const ok =
          c.type === "uuid" ? typeof v === "string" && UUID_RE.test(v)
          : c.type === "bool" ? typeof v === "boolean"
          : c.type === "integer" ? Number.isInteger(v)
          : c.type === "real" ? typeof v === "number" && Number.isFinite(v)
          : c.type === "json" ? true
          : typeof v === "string"
        if (!ok) add({ code: c.type === "uuid" ? "badUuid" : "badValue", table: name, detail: `${c.name}=${String(v).slice(0, 40)}` })
      }
    }
    // Primary keys and declared unique columns / column groups.
    const keys = [...t.columns.filter((c) => c.primaryKey || c.unique).map((c) => [c.name]), ...(t.uniques ?? [])]
    for (const key of keys) {
      const seen = new Set<string>()
      for (const r of rows[name]) {
        if (key.some((k) => r[k] === null || r[k] === undefined)) continue
        const v = JSON.stringify(key.map((k) => r[k]))
        if (seen.has(v)) add({ code: key.length === 1 && key[0] === "id" ? "duplicateId" : "duplicateKey", table: name, detail: key.join("+") })
        seen.add(v)
      }
    }
  }
  // Ids are unique across the whole file.
  const allIds = new Set<string>()
  for (const name of EXPORTED_TABLES) {
    for (const r of rows[name]) {
      if (typeof r.id !== "string") continue
      if (allIds.has(r.id)) add({ code: "duplicateId", table: name, detail: r.id })
      allIds.add(r.id)
    }
  }
  // References.
  for (const name of EXPORTED_TABLES) {
    for (const c of tableDef(name).columns) {
      if (!c.references) continue
      const targets = new Set(rows[c.references.table as ExportedTable]?.map((r) => r[c.references!.column]) ?? [])
      for (const r of rows[name]) {
        if (r[c.name] !== null && r[c.name] !== undefined && !targets.has(r[c.name])) add({ code: "danglingReference", table: name, detail: `${c.name}=${String(r[c.name])}` })
      }
    }
  }
  // Sources: absolute, non-overlapping.
  const sources = rows.source
  for (const s of sources) if (typeof s.path !== "string" || !path.isAbsolute(s.path)) add({ code: "relativeSourcePath", table: "source", detail: String(s.path) })
  for (let i = 0; i < sources.length; i++) {
    for (let j = i + 1; j < sources.length; j++) {
      if (typeof sources[i].path === "string" && typeof sources[j].path === "string" && pathsOverlap(String(sources[i].path), String(sources[j].path))) {
        add({ code: "overlappingSources", table: "source", detail: `${sources[i].path} / ${sources[j].path}` })
      }
    }
  }
  // Relative paths, dates, notes, preferred copies, artwork owner.
  for (const name of ["concert", "media_file", "sidecar_file"] as const) {
    for (const r of rows[name]) if (!isRelative(r.rel_path)) add({ code: "badRelPath", table: name, detail: String(r.rel_path) })
  }
  const preferred = new Map<string, number>()
  for (const c of rows.concert) {
    for (const k of ["scanned_date", "date_override"]) if (c[k] !== null && c[k] !== undefined && !isValidConcertDate(String(c[k]))) add({ code: "badDate", table: "concert", detail: `${k}=${String(c[k])}` })
    if (typeof c.notes === "string" && c.notes.length > MAX_NOTES) add({ code: "notesTooLong", table: "concert", detail: String(c.id) })
    if (c.is_preferred === true && typeof c.dup_key === "string") preferred.set(c.dup_key, (preferred.get(c.dup_key) ?? 0) + 1)
  }
  for (const [key, n] of preferred) if (n > 1) add({ code: "twoPreferred", table: "concert", detail: key })
  for (const a of rows.artwork) {
    const hasConcert = a.concert_id !== null && a.concert_id !== undefined
    const hasArtist = a.artist_key !== null && a.artist_key !== undefined
    if (hasConcert === hasArtist) add({ code: "artworkOwner", table: "artwork", detail: String(a.id) })
  }
  return { file: problems.length ? null : (f as BackupFile), problems }
}

function summarize(file: BackupFile, pathExists: (p: string) => boolean): ImportSummary {
  return {
    sources: file.tables.source.length,
    concerts: file.tables.concert.length,
    notes: file.tables.concert.filter((c) => typeof c.notes === "string" && c.notes !== "").length,
    artwork: file.tables.artwork.length,
    offlineSourcePaths: file.tables.source.map((s) => String(s.path)).filter((p) => !pathExists(p)),
  }
}

/** Parses + validates; with `confirm`, replaces all exported tables (sync history is cleared too). */
export function importCatalog(db: Db, text: string, options: { confirm: boolean; pathExists: (p: string) => boolean }): ImportResult {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return { ok: false, problems: [{ code: "malformedJson" }] }
  }
  const { file, problems } = validateBackup(parsed)
  if (!file) return { ok: false, problems }
  const summary = summarize(file, options.pathExists)
  if (!options.confirm) return { ok: true, summary, imported: false }
  transaction(db, () => {
    // concert ↔ artwork reference each other: check foreign keys at COMMIT instead of per row.
    db.exec("PRAGMA defer_foreign_keys = ON")
    for (const name of ["sync_source", "sync_run", ...[...EXPORTED_TABLES].reverse()]) {
      // Secret settings (TMDb key) stay as they are on this machine.
      if (name === "setting") db.prepare(`DELETE FROM setting WHERE key NOT IN (${SECRET_SETTINGS.map(() => "?").join(", ")})`).run(...SECRET_SETTINGS)
      else db.prepare(`DELETE FROM ${name}`).run()
    }
    for (const name of EXPORTED_TABLES) {
      const t = tableDef(name)
      const cols = t.columns
      const insert = db.prepare(`INSERT INTO ${name} (${cols.map((c) => c.name).join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`)
      for (const r of file.tables[name]) {
        if (name === "setting" && SECRET_SETTINGS.includes(String(r.key))) continue
        insert.run(...cols.map((c) => (r[c.name] === undefined && c.default !== undefined ? toSqliteValue(c, defaultValue(c.default)) : toSqliteValue(c, r[c.name]))))
      }
    }
    // Recompute derived columns (search text, sort keys) with this app version's rules.
    db.exec("PRAGMA user_version = 0")
  })
  return { ok: true, summary, imported: true }
}

function defaultValue(sql: string): unknown {
  if (sql === "0") return false
  if (sql === "1") return true
  if (/^-?\d+(\.\d+)?$/.test(sql)) return Number(sql)
  if (/^'.*'$/.test(sql)) return sql.slice(1, -1).replace(/''/g, "'")
  return null
}
