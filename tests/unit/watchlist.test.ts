import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { openDatabase } from "../../src/lib/db/connection.ts"
import { insertConcert } from "../../src/lib/db/concerts.ts"
import { insertSource } from "../../src/lib/db/sources.ts"
import { addToList, isInList, listIds, removeFromList } from "../../src/lib/db/watchlist.ts"

function seed() {
  const db = openDatabase(path.join(mkdtempSync(path.join(tmpdir(), "cv-wl-")), "t.db"))
  const s = insertSource(db, { path: "/x", name: "X" })
  const add = (artist: string) =>
    insertConcert(db, { source_id: s, rel_path: artist, kind: "folder", scanned_artist: artist, scanned_date: "2024", scanned_venue: null, scanned_city: null, format: "MKV", media_type: "video", total_bytes: 1, duration_seconds: null, quality: null, now: "2026-01-01T00:00:00.000Z" })
  return { db, a: add("A"), b: add("B") }
}

test("add is idempotent and keeps the original added_at; list is newest first", () => {
  const { db, a, b } = seed()
  assert.equal(addToList(db, a, "2026-01-01T00:00:00.000Z"), true)
  assert.equal(addToList(db, b, "2026-01-02T00:00:00.000Z"), true)
  assert.equal(addToList(db, a, "2026-01-03T00:00:00.000Z"), true) // no-op
  assert.deepEqual(listIds(db), [b, a])
  assert.equal(isInList(db, a), true)
})

test("remove is idempotent; unknown concert is refused", () => {
  const { db, a } = seed()
  removeFromList(db, a)
  addToList(db, a)
  removeFromList(db, a)
  removeFromList(db, a)
  assert.equal(isInList(db, a), false)
  assert.equal(addToList(db, "00000000-0000-4000-8000-000000000000"), false)
})

test("missing concert keeps its entry; deleted concert loses it", () => {
  const { db, a, b } = seed()
  addToList(db, a)
  addToList(db, b)
  db.prepare("UPDATE concert SET status = 'missing' WHERE id = ?").run(a)
  db.prepare("DELETE FROM concert WHERE id = ?").run(b)
  assert.deepEqual(listIds(db), [a])
})
