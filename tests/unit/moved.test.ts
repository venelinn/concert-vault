import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { openDatabase } from "../../src/lib/db/connection.ts"
import { getConcert, insertConcert, replaceMediaFiles } from "../../src/lib/db/concerts.ts"
import { insertSource } from "../../src/lib/db/sources.ts"
import { adoptAllMoved, findMoved } from "../../src/lib/scan/moved.ts"

const NOW = "2026-01-01T00:00:00.000Z"

function seed() {
  const db = openDatabase(path.join(mkdtempSync(path.join(tmpdir(), "cv-mv-")), "t.db"))
  const a = insertSource(db, { path: "/old", name: "Old" })
  const b = insertSource(db, { path: "/new", name: "New" })
  const add = (source: string, rel: string, sizes: number[]) => {
    const id = insertConcert(db, { source_id: source, rel_path: rel, kind: "folder", scanned_artist: "U2", scanned_date: "1987", scanned_venue: null, scanned_city: null, format: "MKV", media_type: "video", total_bytes: sizes.reduce((x, y) => x + y, 0), duration_seconds: 3600, quality: null, now: NOW })
    replaceMediaFiles(db, id, sizes.map((bytes, i) => ({ rel_path: `${rel}/part${i}.mkv`, format: "MKV", bytes, duration_seconds: 1800 })))
    return id
  }
  return { db, a, b, add }
}

test("a missing concert whose exact files show up elsewhere adopts the new place and keeps its data", () => {
  const { db, a, b, add } = seed()
  const old = add(a, "U2 - Rattle and Hum", [1_000_001, 2_000_002])
  db.prepare("UPDATE concert SET status = 'missing', notes = 'great', artist_override = 'U2' WHERE id = ?").run(old)
  db.prepare("INSERT INTO watchlist_entry (concert_id, added_at) VALUES (?, ?)").run(old, NOW)
  const fresh = add(b, "Renamed/Rattle", [2_000_002, 1_000_001])
  assert.deepEqual(findMoved(db), [{ missingId: old, newId: fresh }])
  assert.equal(adoptAllMoved(db), 1)
  const c = getConcert(db, old)!
  assert.equal(c.status, "present")
  assert.equal(c.source_id, b)
  assert.equal(c.rel_path, "Renamed/Rattle")
  assert.equal(c.notes, "great")
  assert.equal(getConcert(db, fresh), undefined)
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM media_file WHERE concert_id = ?").get(old) as { n: number }).n, 2)
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM watchlist_entry WHERE concert_id = ?").get(old) as { n: number }).n, 1)
})

test("not adopted: different sizes, a touched new concert, or two candidates", () => {
  const { db, a, b, add } = seed()
  const old = add(a, "X", [500, 600])
  db.prepare("UPDATE concert SET status = 'missing' WHERE id = ?").run(old)
  add(b, "Y", [500, 601])
  assert.equal(findMoved(db).length, 0)
  const touched = add(b, "Z", [500, 600])
  db.prepare("UPDATE concert SET notes = 'mine' WHERE id = ?").run(touched)
  assert.equal(findMoved(db).length, 0)
  db.prepare("UPDATE concert SET notes = '' WHERE id = ?").run(touched)
  add(b, "Z2", [500, 600])
  assert.equal(findMoved(db).length, 0)
})
