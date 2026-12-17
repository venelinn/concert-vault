import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { openDatabase, type Db } from "../../src/lib/db/connection.ts"
import { getConcert, setNotes, setOverrides, type ConcertRow } from "../../src/lib/db/concerts.ts"
import { getSource, insertSource, relocateSource } from "../../src/lib/db/sources.ts"
import { stmt } from "../../src/lib/db/statements.ts"
import { getLatestSyncStatus, startSync, syncOneSource } from "../../src/lib/scan/runner.ts"

function setup() {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), "cv-merge-")))
  const db = openDatabase(path.join(root, "data", "test.db"))
  return { root, db }
}

function makeShow(dir: string, name: string, files: string[]) {
  mkdirSync(path.join(dir, name), { recursive: true })
  for (const f of files) writeFileSync(path.join(dir, name, f), "not really audio")
}

const all = (db: Db) => stmt(db, "SELECT * FROM concert ORDER BY rel_path").all() as ConcertRow[]

async function syncAll(db: Db) {
  const started = startSync(db)
  assert.ok(started.ok)
  await started.done
  return getLatestSyncStatus(db)!
}

test("sync adds concerts, keeps owner data on re-sync, and handles missing → present", async () => {
  const { root, db } = setup()
  const lib = path.join(root, "a")
  makeShow(lib, "Radiohead - 1997-06-28 - Glastonbury, Pilton", ["01.flac", "02.flac"])
  makeShow(lib, "Phish - 1995-12-31 - MSG, New York", ["01.mp3"])
  const sourceId = insertSource(db, { path: lib, name: "A" })

  let status = await syncAll(db)
  assert.equal(status.state, "done")
  assert.deepEqual(
    { found: status.sources[0].found, added: status.sources[0].added, missing: status.sources[0].missing },
    { found: 2, added: 2, missing: 0 },
  )
  const radiohead = all(db).find((c) => c.rel_path.startsWith("Radiohead"))!
  assert.match(radiohead.id, /^[0-9a-f-]{36}$/)
  assert.equal(radiohead.scanned_artist, "Radiohead")
  assert.equal(radiohead.format, "FLAC")

  // Owner data that a sync must never touch.
  setOverrides(db, radiohead.id, { venue: "Pyramid Stage" })
  setNotes(db, radiohead.id, "Best Paranoid Android")
  stmt(db, "UPDATE concert SET is_preferred = 1 WHERE id = ?").run(radiohead.id)
  const before = getConcert(db, radiohead.id)!

  status = await syncAll(db)
  const after = getConcert(db, radiohead.id)!
  for (const key of ["artist_override", "date_override", "venue_override", "city_override", "notes", "added_at", "is_preferred", "poster_artwork_id", "backdrop_artwork_id"] as const) {
    assert.equal(after[key], before[key], `${key} must survive a sync`)
  }
  assert.equal(status.sources[0].added, 0)

  // Remove a show from disk → missing; put it back → present again, same id.
  renameSync(path.join(lib, "Phish - 1995-12-31 - MSG, New York"), path.join(root, "phish-away"))
  status = await syncAll(db)
  assert.equal(status.sources[0].missing, 1)
  const phish = all(db).find((c) => c.rel_path.startsWith("Phish"))!
  assert.equal(phish.status, "missing")

  renameSync(path.join(root, "phish-away"), path.join(lib, "Phish - 1995-12-31 - MSG, New York"))
  status = await syncAll(db)
  assert.equal(getConcert(db, phish.id)!.status, "present")
  assert.equal(status.sources[0].updated, 1)
  assert.equal(getSource(db, sourceId)!.last_synced_at !== null, true)
})

test("an offline source is skipped and none of its concerts become missing (SC-009)", async () => {
  const { root, db } = setup()
  const lib = path.join(root, "drive")
  makeShow(lib, "Show 2001", ["a.mp3"])
  insertSource(db, { path: lib, name: "Drive" })
  await syncAll(db)

  renameSync(lib, path.join(root, "drive-unplugged"))
  const status = await syncAll(db)
  assert.equal(status.sources[0].state, "offline")
  assert.equal(all(db).filter((c) => c.status === "missing").length, 0)
})

test("an interrupted walk marks nothing missing", async () => {
  const { root, db } = setup()
  const lib = path.join(root, "x")
  makeShow(lib, "Show 2001", ["a.mp3"])
  makeShow(lib, "Show 2002", ["a.mp3"])
  const sourceId = insertSource(db, { path: lib, name: "X" })
  await syncAll(db)

  const controller = new AbortController()
  controller.abort()
  stmt(db, "INSERT INTO sync_run (id, scope, started_at, state) VALUES ('r', 'source', 'now', 'running')").run()
  stmt(db, "INSERT INTO sync_source (id, run_id, source_id, source_name, state) VALUES ('s', 'r', ?, 'X', 'pending')").run(sourceId)
  const state = await syncOneSource(db, getSource(db, sourceId)!, "s", controller.signal)
  assert.equal(state, "interrupted")
  assert.equal(all(db).filter((c) => c.status === "missing").length, 0)
})

test("syncing one source leaves other sources untouched; relocating keeps concerts", async () => {
  const { root, db } = setup()
  const a = path.join(root, "a")
  const b = path.join(root, "b")
  makeShow(a, "Alpha 1999", ["1.mp3"])
  makeShow(b, "Beta 2005", ["1.mp3"])
  const aId = insertSource(db, { path: a, name: "A" })
  const bId = insertSource(db, { path: b, name: "B" })
  await syncAll(db)
  const betaBefore = all(db).find((c) => c.source_id === bId)!

  makeShow(a, "Gamma 2010", ["1.mp3"])
  const started = startSync(db, aId)
  assert.ok(started.ok)
  await started.done
  assert.equal(all(db).length, 3)
  assert.equal(getConcert(db, betaBefore.id)!.scanned_at, betaBefore.scanned_at)

  // Drive remounted elsewhere: relocate, sync, same concert ids.
  const moved = path.join(root, "b-moved")
  renameSync(b, moved)
  relocateSource(db, bId, moved)
  const again = startSync(db, bId)
  assert.ok(again.ok)
  await again.done
  assert.equal(getConcert(db, betaBefore.id)!.status, "present")
})

test("a second sync cannot start while one is running", async () => {
  const { root, db } = setup()
  const lib = path.join(root, "a")
  makeShow(lib, "Alpha 1999", ["1.mp3"])
  insertSource(db, { path: lib, name: "A" })
  const first = startSync(db)
  const second = startSync(db)
  assert.ok(first.ok)
  assert.deepEqual(second, { ok: false, error: "syncRunning" })
  await first.done
})

test("a folder left with one video after the other is removed keeps that concert (same id, owner data)", async () => {
  const { root, db } = setup()
  const lib = path.join(root, "a")
  makeShow(lib, "Judas Priest", ["Judas Priest - British Steel 2010.mkv", "Judas Priest - Epitaph 2012.mkv"])
  insertSource(db, { path: lib, name: "A" })

  await syncAll(db)
  const steel = all(db).find((c) => c.rel_path.includes("British Steel"))!
  assert.ok(steel, "two videos in one folder: one concert per file")
  assert.equal(steel.kind, "file")
  setOverrides(db, steel.id, { city: "Hollywood" })

  rmSync(path.join(lib, "Judas Priest", "Judas Priest - Epitaph 2012.mkv"))
  await syncAll(db)

  const rows = all(db)
  const present = rows.filter((c) => c.status === "present")
  assert.equal(present.length, 1)
  assert.equal(present[0].id, steel.id, "the same concert, not a new one")
  assert.equal(present[0].rel_path, "Judas Priest")
  assert.equal(present[0].kind, "folder")
  assert.equal(present[0].city_override, "Hollywood")
  assert.equal(rows.filter((c) => c.rel_path.includes("British Steel")).length, 0, "no row left behind as missing")
})
