import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { openDatabase } from "../../src/lib/db/connection.ts"
import { insertConcert, replaceMediaFiles } from "../../src/lib/db/concerts.ts"
import { insertSource } from "../../src/lib/db/sources.ts"
import { privateNeedles, sanitizeDatabase } from "../../src/lib/publish/sanitize.ts"

test("a file name used as a concert's title or venue never reaches the published copy", () => {
  const db = openDatabase(path.join(mkdtempSync(path.join(tmpdir(), "cv-pub-")), "t.db"))
  const s = insertSource(db, { path: "/Volumes/disk/Music Video", name: "Music Video" })
  const id = insertConcert(db, { source_id: s, rel_path: "BG/50 years.the.crickets.mkv", kind: "file", scanned_artist: null, scanned_date: null, scanned_venue: "50 years.the.crickets.mkv", scanned_city: null, format: "MKV", media_type: "video", total_bytes: 1, duration_seconds: null, quality: null })
  replaceMediaFiles(db, id, [{ rel_path: "BG/50 years.the.crickets.mkv", format: "MKV", bytes: 1, duration_seconds: 60 }])
  db.prepare("UPDATE concert SET title = '50 years.the.crickets.mkv', venue_override = '50 години' WHERE id = ?").run(id)
  const needles = privateNeedles(db)
  sanitizeDatabase(db)
  const row = db.prepare("SELECT title, scanned_venue, venue_override, search_text, rel_path FROM concert WHERE id = ?").get(id) as Record<string, string>
  const text = JSON.stringify(row).toLowerCase()
  for (const n of needles) assert.ok(!text.includes(n.toLowerCase()), `leaked: ${n}`)
  assert.equal(row.title, "50 years the crickets")
  assert.equal(row.venue_override, "50 години")
  assert.ok(row.search_text.includes("50 години"))
})

test("a source name that is ordinary wording in the app's own copy isn't a leak; its path still is", () => {
  const db = openDatabase(path.join(mkdtempSync(path.join(tmpdir(), "cv-pub-")), "t.db"))
  insertSource(db, { path: "/Volumes/disk/DVDRips", name: "DVD Rips" })
  insertSource(db, { path: "/Volumes/disk/Bootlegs", name: "Bootlegs" })
  const needles = privateNeedles(db, '{"a": "live recordings, DVD rips and downloads"}')
  assert.ok(!needles.includes("DVD Rips"))
  assert.ok(needles.includes("Bootlegs"))
  assert.ok(needles.includes("/Volumes/disk/DVDRips"))
})

test("watch history never reaches the published copy (spec 007 FR-006)", async () => {
  const { storeSessions } = await import("../../src/lib/history/sessions.ts")
  const db = openDatabase(path.join(mkdtempSync(path.join(tmpdir(), "cv-pub-")), "t.db"))
  const s = insertSource(db, { path: "/Volumes/disk/Music", name: "Music" })
  const id = insertConcert(db, { source_id: s, rel_path: "A", kind: "folder", scanned_artist: "A", scanned_date: null, scanned_venue: null, scanned_city: null, format: "MKV", media_type: "video", total_bytes: 1, duration_seconds: 600, quality: null })
  storeSessions(db, "tv-living-room", [{ id: "00000000-0000-4000-8000-000000000001", concertId: id, startedAt: "2026-12-09T20:00:00.000Z", endedAt: "2026-12-09T20:10:00.000Z", played: 600, furthest: 600, duration: 600, finished: true, songs: [{ n: 1, title: "Song" }] }], "nas")
  sanitizeDatabase(db)
  for (const table of ["watch_session", "watch_session_song"]) {
    assert.equal((db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n, 0, table)
  }
})
