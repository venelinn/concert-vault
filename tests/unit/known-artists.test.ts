import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { openDatabase } from "../../src/lib/db/connection.ts"
import { getConcert, insertConcert, setOverrides } from "../../src/lib/db/concerts.ts"
import { insertSource } from "../../src/lib/db/sources.ts"
import { resolveKnownArtists } from "../../src/lib/scan/known-artists.ts"
import { dismissMergeSuggestion, mergeArtists, mergeSuggestions, setConcertBand } from "../../src/lib/fix/merge.ts"

function seed() {
  const db = openDatabase(path.join(mkdtempSync(path.join(tmpdir(), "cv-ka-")), "t.db"))
  const s = insertSource(db, { path: "/x", name: "X" })
  let n = 0
  const add = (artist: string | null, relPath = `c${++n}`, title: string | null = null) => {
    const id = insertConcert(db, { source_id: s, rel_path: relPath, kind: "folder", scanned_artist: artist, scanned_date: null, scanned_venue: null, scanned_city: null, format: "MKV", media_type: "video", total_bytes: 1, duration_seconds: null, quality: null })
    if (title) db.prepare("UPDATE concert SET title = ? WHERE id = ?").run(title, id)
    return id
  }
  return { db, add }
}

test("names starting with a known artist become that artist; unknowns are matched by title/folder", () => {
  const { db, add } = seed()
  add("Pink Floyd")
  add("Pink Floyd")
  add("David Gilmour")
  add("David Gilmour")
  const shine = add("Pink Floyd Shine On Live")
  const bd1 = add(null, "Gilmour/David Gilmour Live at the Circus Maximus BD1", "David Gilmour: Live at the Circus Maximus")
  const folderOnly = add(null, "x/Pink Floyd - Pulse Disc 2")
  add("Eric Clapton"); add("Eric Clapton")
  const collab = add("Eric Clapton & Steve Winwood")
  const ft = add("Pink Floyd ft. Someone")
  const pinned = add("Pink Floyd Live")
  setOverrides(db, pinned, { artist: "Pink Floyd Live" }) // a correction always wins
  assert.equal(resolveKnownArtists(db), 3)
  assert.deepEqual([getConcert(db, shine)?.scanned_artist, getConcert(db, shine)?.scanned_venue], ["Pink Floyd", "Shine On Live"])
  assert.deepEqual([getConcert(db, bd1)?.scanned_artist, getConcert(db, bd1)?.scanned_venue], ["David Gilmour", "Live at the Circus Maximus"])
  assert.equal(getConcert(db, folderOnly)?.scanned_artist, "Pink Floyd")
  assert.equal(getConcert(db, pinned)?.artist_key, "pink floyd live")
  assert.equal(getConcert(db, collab)?.artist_key, "eric clapton & steve winwood")
  assert.equal(getConcert(db, ft)?.scanned_artist, "Pink Floyd ft. Someone")
  assert.equal(resolveKnownArtists(db), 0) // stable
})

test("a bigger band is never moved into a smaller one, and one-off names are not 'known'", () => {
  const { db, add } = seed()
  add("Guns")
  const gnr = [add("Guns N Roses"), add("Guns N Roses")]
  assert.equal(resolveKnownArtists(db), 0)
  assert.equal(getConcert(db, gnr[0])?.artist_key, "guns n roses")
})

test("merge, suggestions, dismissals and setting a band on an unknown concert", async () => {
  const { db, add } = seed()
  add("Pink Floyd"); add("Pink Floyd")
  const shine = add("Pink Floyd Shine On Live")
  add("The Beatles"); add("The Beatles")
  const b = add("Beatles")
  const unknown = add(null, "untitled")
  const suggestions = mergeSuggestions(db).map((s) => [s.from.artistKey, s.to.artistKey, s.reason])
  assert.deepEqual(suggestions.sort(), [["beatles", "the beatles", "spelling"], ["pink floyd shine on live", "pink floyd", "prefix"]])
  dismissMergeSuggestion(db, "beatles", "the beatles")
  assert.equal(mergeSuggestions(db).length, 1)
  assert.equal(await mergeArtists(db, "pink floyd shine on live", "pink floyd"), 1)
  assert.equal(getConcert(db, shine)?.artist_override, "Pink Floyd")
  assert.equal(mergeSuggestions(db).length, 0)
  assert.equal(await mergeArtists(db, "beatles", "the beatles"), 1)
  assert.equal(getConcert(db, b)?.artist_key, "the beatles")
  assert.ok(setConcertBand(db, unknown, "pink floyd"))
  assert.equal(getConcert(db, unknown)?.artist_key, "pink floyd")
})
