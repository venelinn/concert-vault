import { test } from "node:test"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { openDatabase } from "../../src/lib/db/connection.ts"
import { insertConcert } from "../../src/lib/db/concerts.ts"
import { TABLES } from "../../src/lib/db/schema.ts"
import { insertSource } from "../../src/lib/db/sources.ts"
import { defaultSchemaPath, sqlExport } from "../../src/lib/portability/sql-export.ts"
import { POSTGRES_TYPE } from "../../src/lib/portability/types.ts"

function pgColumns(): Map<string, Map<string, string>> {
  const sql = readFileSync(defaultSchemaPath(), "utf8").replace(/--.*$/gm, "")
  const tables = new Map<string, Map<string, string>>()
  for (const m of sql.matchAll(/CREATE TABLE IF NOT EXISTS (\w+) \(([\s\S]*?)\n\);/g)) {
    const cols = new Map<string, string>()
    for (const line of m[2].split("\n").map((l) => l.trim()).filter(Boolean)) {
      if (/^(CHECK|UNIQUE|PRIMARY|FOREIGN|CONSTRAINT)\b/.test(line)) continue
      const [name, ...rest] = line.split(/\s+/)
      cols.set(name, rest.join(" ").replace(/,$/, ""))
    }
    tables.set(m[1], cols)
  }
  return tables
}

test("db/postgres/schema.sql declares the same tables and columns, with matching types", () => {
  const pg = pgColumns()
  assert.deepEqual([...pg.keys()].sort(), TABLES.map((t) => t.name).sort())
  for (const t of TABLES) {
    const cols = pg.get(t.name)!
    assert.deepEqual([...cols.keys()].sort(), t.columns.map((c) => c.name).sort(), t.name)
    for (const c of t.columns) assert.ok(cols.get(c.name)!.startsWith(POSTGRES_TYPE[c.type]), `${t.name}.${c.name}: ${cols.get(c.name)} vs ${POSTGRES_TYPE[c.type]}`)
  }
})

function seeded(n: number) {
  const db = openDatabase(path.join(mkdtempSync(path.join(tmpdir(), "cv-pg-")), "t.db"))
  const s = insertSource(db, { path: "/Volumes/It's here", name: "Ext" })
  for (let i = 0; i < n; i++) {
    insertConcert(db, { source_id: s, rel_path: `Show ${i}`, kind: "folder", scanned_artist: "Guns N' Roses", scanned_date: "1992", scanned_venue: null, scanned_city: null, format: "MKV", media_type: "video", total_bytes: 1, duration_seconds: null, quality: '{"resolution":"1080p"}' })
  }
  db.prepare("INSERT INTO setting (key, value, updated_at) VALUES ('tmdb_api_key', '\"secret\"', 'now')").run()
  return db
}

test("SQL export: transaction, verbatim schema, literals, dependency order, batches of 500, no secrets", () => {
  const sql = [...sqlExport(seeded(501), { schemaPath: defaultSchemaPath(), artworkDir: "/data/artwork", now: "2026-11-29T10:00:00.000Z" })].join("")
  assert.ok(sql.includes("\nBEGIN;\n") && sql.trimEnd().endsWith("COMMIT;"))
  assert.ok(sql.includes(readFileSync(defaultSchemaPath(), "utf8").trimEnd()))
  assert.ok(sql.includes("'/Volumes/It''s here'") && sql.includes("'Guns N'' Roses'"))
  assert.ok(sql.includes(`'{"resolution":"1080p"}'::jsonb`))
  assert.match(sql, /'Ext', '\/Volumes\/It''s here', '[^']+', NULL, false, false\)/) // bools → false
  assert.equal((sql.match(/^INSERT INTO concert /gm) ?? []).length, 2) // 500 + 1
  const order = ["INSERT INTO source", "INSERT INTO concert"].map((s) => sql.indexOf(s))
  assert.ok(order[0] > 0 && order[0] < order[1])
  assert.ok(!sql.includes("secret"))
})

test("loads into Postgres when PG_TEST_URL is set (SC-014)", { skip: !process.env.PG_TEST_URL }, () => {
  const file = path.join(mkdtempSync(path.join(tmpdir(), "cv-pgf-")), "x.sql")
  writeFileSync(file, [...sqlExport(seeded(3), { schemaPath: defaultSchemaPath(), artworkDir: "/x" })].join(""))
  execFileSync("psql", [process.env.PG_TEST_URL!, "-v", "ON_ERROR_STOP=1", "-q", "-f", file])
  const n = execFileSync("psql", [process.env.PG_TEST_URL!, "-tAc", "select count(*) from concert"], { encoding: "utf8" }).trim()
  assert.equal(n, "3")
})
