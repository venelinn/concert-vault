// Postgres / Supabase export (FR-032, contracts/postgres-export.md): one transaction with the
// verbatim db/postgres/schema.sql and INSERTs in batches of 500, streamed (no giant string).

import { readFileSync } from "node:fs"
import path from "node:path"
import { readTableRows } from "../backup/export.ts"
import { EXPORTED_TABLES, tableDef } from "../backup/format.ts"
import type { Db } from "../db/connection.ts"
import type { Column } from "../db/schema.ts"

const BATCH = 500
const DEFERRED = ["poster_artwork_id", "backdrop_artwork_id"]

/** One SQL literal for a stored SQLite value (contracts/postgres-export.md "Rules"). */
export function sqlLiteral(c: Column, v: unknown): string {
  if (v === null || v === undefined) return "NULL"
  const quote = (s: string) => `'${s.replace(/'/g, "''")}'`
  switch (c.type) {
    case "bool":
      return Number(v) === 1 ? "true" : "false"
    case "integer":
    case "real":
      return String(Number(v))
    case "json":
      return `${quote(String(v))}::jsonb`
    default:
      return quote(String(v))
  }
}

export function* sqlExport(db: Db, options: { schemaPath: string; artworkDir: string; now?: string }): Generator<string> {
  const now = options.now ?? new Date().toISOString()
  yield `-- concert-vault Postgres export, format 1, exported ${now}\n`
  yield `-- Artwork files are not included. Local folder: ${options.artworkDir} (upload to a storage bucket;\n`
  yield `-- object name = artwork.cache_key || '-' || size || '.v2.webp').\n`
  yield "-- Contains your local folder paths and notes.\n"
  yield "BEGIN;\n\n-- 1. schema (verbatim from db/postgres/schema.sql)\n"
  yield readFileSync(options.schemaPath, "utf8").trimEnd() + "\n\n-- 2. data\n"
  const later: string[] = []
  for (const name of EXPORTED_TABLES) {
    const t = tableDef(name)
    const rows = readTableRows(db, name)
    if (rows.length === 0) continue
    const cols = t.columns
    for (let i = 0; i < rows.length; i += BATCH) {
      const values = rows.slice(i, i + BATCH).map((r) => `  (${cols.map((c) => (name === "concert" && DEFERRED.includes(c.name) ? "NULL" : sqlLiteral(c, r[c.name]))).join(", ")})`)
      yield `INSERT INTO ${name} (${cols.map((c) => c.name).join(", ")}) VALUES\n${values.join(",\n")};\n`
    }
    if (name === "concert") {
      for (const r of rows) {
        const sets = DEFERRED.filter((k) => r[k] !== null && r[k] !== undefined).map((k) => `${k} = ${sqlLiteral({ name: k, type: "uuid" }, r[k])}`)
        if (sets.length) later.push(`UPDATE concert SET ${sets.join(", ")} WHERE id = ${sqlLiteral({ name: "id", type: "uuid" }, r.id)};`)
      }
    }
    if (name === "artwork" && later.length) yield `${later.join("\n")}\n`
  }
  yield "\nCOMMIT;\n"
}

export function defaultSchemaPath(root = process.cwd()): string {
  return path.join(root, "db", "postgres", "schema.sql")
}
