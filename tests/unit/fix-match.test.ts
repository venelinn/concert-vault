import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { openDatabase } from "../../src/lib/db/connection.ts"
import { getConcert, insertConcert, setNotes, setOverrides } from "../../src/lib/db/concerts.ts"
import { insertSource } from "../../src/lib/db/sources.ts"
import { chooseConcertArtwork, refreshConcert, renameArtist } from "../../src/lib/fix/local.ts"
import { syncCandidate } from "../../src/lib/scan/runner.ts"

function setup() {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), "cv-fix-")))
  process.env.CONCERT_VAULT_DATA_DIR = path.join(root, "data")
  const db = openDatabase(path.join(root, "data", "t.db"))
  const lib = path.join(root, "lib")
  const sourceId = insertSource(db, { path: lib, name: "Lib" })
  const add = (relPath: string, artist: string) =>
    insertConcert(db, { source_id: sourceId, rel_path: relPath, kind: "folder", scanned_artist: artist, scanned_date: "2001", scanned_venue: null, scanned_city: null, format: "MP3", media_type: "audio", total_bytes: 1, duration_seconds: null, quality: null })
  return { db, lib, sourceId, add }
}

test("rename artist everywhere sets the correction on exactly that artist's concerts", () => {
  const { db, add } = setup()
  const a = add("a", "Grateful Dead")
  const b = add("b", "grateful dead")
  const c = add("c", "Phish")
  assert.equal(renameArtist(db, "grateful dead", "The Grateful Dead"), 2)
  assert.equal(getConcert(db, a)?.artist_override, "The Grateful Dead")
  assert.equal(getConcert(db, b)?.artist_override, "The Grateful Dead")
  assert.equal(getConcert(db, c)?.artist_override, null)
})

test("refresh from files re-reads one concert, keeps notes and corrections, reports changes", async () => {
  const { db, lib, add } = setup()
  mkdirSync(path.join(lib, "Wilco - 2004-06-12 - Chicago"), { recursive: true })
  writeFileSync(path.join(lib, "Wilco - 2004-06-12 - Chicago", "01.mp3"), "x")
  const id = add("Wilco - 2004-06-12 - Chicago", "Old Name")
  setNotes(db, id, "keep me")
  setOverrides(db, id, { venue: "Pritzker Pavilion" })
  const result = await refreshConcert(db, id, syncCandidate)
  assert.ok(result.ok)
  assert.ok(result.changes.some((c) => c.field === "scanned_artist" && c.after === "Wilco"))
  const after = getConcert(db, id)!
  assert.equal(after.notes, "keep me")
  assert.equal(after.venue_override, "Pritzker Pavilion")
  assert.equal(after.scanned_date, "2004-06-12")
})

test("refresh refuses a concert whose folder is gone", async () => {
  const { db, add } = setup()
  const id = add("Gone 2001", "Gone")
  mkdirSync(path.join(process.env.CONCERT_VAULT_DATA_DIR!, ".."), { recursive: true })
  const result = await refreshConcert(db, id, syncCandidate)
  assert.deepEqual(result, { ok: false, error: "sourceOffline" }) // the source folder itself doesn't exist
})

test("an artwork choice must belong to the concert (or its band) and match the role", () => {
  const { db, add } = setup()
  const id = add("x", "Ghost")
  const other = add("y", "Adele")
  db.prepare(`INSERT INTO artwork (id, concert_id, artist_key, origin, role, source_ref, cache_key, width, height, dominant_color, placeholder, rank, created_at)
              VALUES ('art-1', ?, NULL, 'folder', 'poster', 'p.jpg', 'art-1', 1, 1, '#000000', 'data:,', 0, 'now')`).run(other)
  assert.equal(chooseConcertArtwork(db, id, "poster", "art-1"), false)
  assert.equal(chooseConcertArtwork(db, other, "backdrop", "art-1"), false)
  assert.equal(chooseConcertArtwork(db, other, "poster", "art-1"), true)
  assert.equal(chooseConcertArtwork(db, other, "poster", null), true)
})

test("your image can be used as poster and backdrop without uploading it twice", async () => {
  const { db, add } = setup()
  const { addManualConcertArtwork, reuseManualArtwork } = await import("../../src/lib/fix/local.ts")
  const sharp = (await import("sharp")).default
  const id = add("x", "Ghost")
  const png = new Uint8Array(await sharp({ create: { width: 1200, height: 800, channels: 3, background: "#3366aa" } }).png().toBuffer())
  const roles = () => (db.prepare("SELECT role FROM artwork WHERE concert_id = ? AND origin = 'manual' ORDER BY role").all(id) as { role: string }[]).map((r) => r.role)

  const poster = await addManualConcertArtwork(db, id, "poster", png, "upload:aaaa:live.png")
  assert.deepEqual(roles(), ["poster"])
  // A second, different upload with the same file name is a second image, not a replacement.
  await addManualConcertArtwork(db, id, "poster", png, "upload:bbbb:live.png")
  assert.deepEqual(roles(), ["poster", "poster"])

  const backdrop = await reuseManualArtwork(db, id, poster, "backdrop")
  assert.ok(backdrop)
  assert.deepEqual(roles(), ["backdrop", "poster", "poster"])
  // Cropped from the kept original (1200 px wide), not from the 2:3 poster crop.
  const row = db.prepare("SELECT width, source_ref FROM artwork WHERE id = ?").get(backdrop) as { width: number; source_ref: string }
  assert.equal(row.width, 1200)
  assert.equal(row.source_ref, "upload:aaaa:live.png")
  // Same use again → nothing new.
  assert.equal(await reuseManualArtwork(db, id, poster, "poster"), null)
})
