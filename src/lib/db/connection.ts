// SQLite connection through Node's built-in node:sqlite (research R1).

import { mkdirSync } from "node:fs"
import path from "node:path"
import { DatabaseSync } from "node:sqlite"
import { ADDED_COLUMNS, REBUILT_TABLES, TABLES, columnDdl, createTableSql, sqliteDdl } from "./schema.ts"

export type Db = DatabaseSync

export function dataDir(): string {
  return path.resolve(process.env.CONCERT_VAULT_DATA_DIR ?? path.join(process.cwd(), "data"))
}

export function artworkDir(): string {
  return path.join(dataDir(), "artwork")
}

/** Opens (creating if needed) a catalog database at `file` and applies the schema idempotently. */
export function openDatabase(file: string): Db {
  mkdirSync(path.dirname(file), { recursive: true })
  const db = new DatabaseSync(file, { enableForeignKeyConstraints: true })
  db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;")
  db.exec(sqliteDdl())
  migrate(db)
  return db
}

/**
 * Brings an existing database up to the current schema: adds new columns (CREATE TABLE IF NOT
 * EXISTS won't) and rebuilds tables whose CHECK constraints changed (SQLite can't alter those).
 */
function migrate(db: Db): void {
  for (const { table, column } of ADDED_COLUMNS) {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]
    if (!cols.some((c) => c.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${columnDdl(table, column)}`)
  }
  for (const { table, marker } of REBUILT_TABLES) {
    const row = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(table) as { sql: string } | undefined
    if (!row || row.sql.includes(marker)) continue
    const columns = (TABLES.find((t) => t.name === table)?.columns ?? []).map((c) => c.name)
    const existing = new Set((db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name))
    const shared = columns.filter((c) => existing.has(c)).join(", ")
    // Foreign keys are off for the swap: with them on, dropping a table that others point to
    // (concert) would delete their rows through ON DELETE CASCADE. The pragma only takes effect
    // outside a transaction.
    db.exec("PRAGMA foreign_keys = OFF")
    db.exec("BEGIN IMMEDIATE")
    try {
      db.exec(createTableSql(table, `${table}__new`))
      db.exec(`INSERT INTO ${table}__new (${shared}) SELECT ${shared} FROM ${table}`)
      db.exec(`DROP TABLE ${table}`)
      db.exec(`ALTER TABLE ${table}__new RENAME TO ${table}`)
      const broken = db.prepare("PRAGMA foreign_key_check").all()
      if (broken.length) throw new Error(`Rebuilding ${table} would break ${broken.length} references`)
      db.exec("COMMIT")
    } catch (error) {
      db.exec("ROLLBACK")
      throw error
    } finally {
      db.exec("PRAGMA foreign_keys = ON")
    }
    // The table's indexes went with the old table.
    db.exec(sqliteDdl())
  }
}

const globalForDb = globalThis as unknown as { __concertVaultDb?: Db; __concertVaultSchema?: string }

/** Fingerprint of the schema this code expects; a change re-applies DDL + migrations. */
const SCHEMA_FINGERPRINT = `${sqliteDdl().length}:${ADDED_COLUMNS.length}:${REBUILT_TABLES.length}`

/**
 * Shared app connection, kept across Next.js hot reloads. When new code with schema changes is
 * hot-reloaded into a running server, the kept connection is migrated before use.
 */
export function getDb(): Db {
  if (!globalForDb.__concertVaultDb) {
    mkdirSync(artworkDir(), { recursive: true })
    globalForDb.__concertVaultDb = openDatabase(path.join(dataDir(), "concert-vault.db"))
    globalForDb.__concertVaultSchema = SCHEMA_FINGERPRINT
  } else if (globalForDb.__concertVaultSchema !== SCHEMA_FINGERPRINT) {
    globalForDb.__concertVaultDb.exec(sqliteDdl())
    migrate(globalForDb.__concertVaultDb)
    globalForDb.__concertVaultSchema = SCHEMA_FINGERPRINT
  }
  return globalForDb.__concertVaultDb
}

/** Runs `fn` inside a transaction (BEGIN IMMEDIATE … COMMIT / ROLLBACK). */
export function transaction<T>(db: Db, fn: () => T): T {
  db.exec("BEGIN IMMEDIATE")
  try {
    const result = fn()
    db.exec("COMMIT")
    return result
  } catch (error) {
    db.exec("ROLLBACK")
    throw error
  }
}

export function nowIso(): string {
  return new Date().toISOString()
}
