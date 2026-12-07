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
