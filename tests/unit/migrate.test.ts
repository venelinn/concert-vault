import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { DatabaseSync } from "node:sqlite"
import { openDatabase } from "../../src/lib/db/connection.ts"
import { getSettings, saveSetting } from "../../src/lib/db/settings.ts"

test("an older database is upgraded: setting CHECK rebuilt, values kept, new keys accepted", () => {
  const file = path.join(mkdtempSync(path.join(tmpdir(), "cv-migrate-")), "old.db")
  const old = new DatabaseSync(file)
  old.exec(`CREATE TABLE setting (
    key TEXT PRIMARY KEY CHECK (key IN ('online_artwork', 'default_view')),
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`)
  old.exec(`INSERT INTO setting VALUES ('online_artwork', 'true', '2026-11-29T00:00:00.000Z')`)
  old.close()

  const db = openDatabase(file)
  assert.equal(getSettings(db).online_artwork, true) // kept
  saveSetting(db, "tmdb_api_key", "abcdef0123456789") // used to fail the old CHECK
  assert.equal(getSettings(db).tmdb_api_key, "abcdef0123456789")
  // Re-opening is a no-op.
  assert.equal(getSettings(openDatabase(file)).tmdb_api_key, "abcdef0123456789")
})
