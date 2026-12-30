import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { openDatabase } from "../../src/lib/db/connection.ts"
import { getConcert, insertConcert, setContentType } from "../../src/lib/db/concerts.ts"
import { listBands } from "../../src/lib/db/bands.ts"
import { catalogQuery } from "../../src/lib/db/queries.ts"
import { applySourceType, insertSource, setHomeVideos } from "../../src/lib/db/sources.ts"
import { HOME_VIDEOS_ID, homeLists, playlistView } from "../../src/lib/playlists/view.ts"
import { sanitizeDatabase } from "../../src/lib/publish/sanitize.ts"
import { DEFAULT_STATE } from "../../src/lib/search/url-state.ts"
import { recognize, type DirNode } from "../../src/lib/scan/recognize.ts"
import { adoptFoldersAsFiles } from "../../src/lib/scan/runner.ts"
import { replaceMediaFiles } from "../../src/lib/db/concerts.ts"
import { reportProgress } from "../../src/lib/db/progress.ts"
import { addToList } from "../../src/lib/db/watchlist.ts"
import { homeShelves } from "../../src/lib/shelves/home.ts"

const NOW = "2026-01-01T00:00:00.000Z"

function seed() {
  const db = openDatabase(path.join(mkdtempSync(path.join(tmpdir(), "cv-home-")), "t.db"))
  const concerts = insertSource(db, { path: "/hd", name: "HD" })
  const lea = insertSource(db, { path: "/lea", name: "Lea" })
  const add = (source: string, rel: string, artist: string, date = "2020") =>
    insertConcert(db, { source_id: source, rel_path: rel, kind: "file", scanned_artist: artist, scanned_date: date, scanned_venue: null, scanned_city: null, format: "MKV", media_type: "video", total_bytes: 1, duration_seconds: 600, quality: null, now: NOW })
  return { db, concerts, lea, add }
}

const type = (db: ReturnType<typeof seed>["db"], id: string) => getConcert(db, id)!.content_type

test("a source's Home videos switch types its items, and leaves the ones typed by hand alone", () => {
  const { db, lea, add } = seed()
  const jazz = add(lea, "Lea Jazz 10-03-2020.mkv", "Lea Jazz")
  const film = add(lea, "Ballet film.mkv", "Ballet")
  setContentType(db, film, "film")
  setHomeVideos(db, lea, true)
  assert.equal(type(db, jazz), "home")
  assert.equal(type(db, film), "film")
  // A new file in a Home videos folder is a home video straight away.
  assert.equal(type(db, add(lea, "Dances 2018.mkv", "Dances")), "home")
  // Marked as a concert by hand: a sync (applySourceType) doesn't change it back.
  setContentType(db, jazz, null)
  applySourceType(db, lea)
  assert.equal(type(db, jazz), null)
  setHomeVideos(db, lea, false)
  assert.equal(type(db, film), "film")
  assert.equal(homeLists(db).length, 0)
})

test("a home video typed by hand stays one when its source's switch is off", () => {
  const { db, concerts, add } = seed()
  const wedding = add(concerts, "Wedding.mkv", "Wedding")
  setContentType(db, wedding, "home")
  applySourceType(db, concerts)
  assert.equal(type(db, wedding), "home")
})

test("Concerts, bands and the Home videos list: home videos stay out of the first two", () => {
  const { db, concerts, lea, add } = seed()
  const gig = add(concerts, "Metallica - Seattle 1989.mkv", "Metallica", "1989-08-29")
  setHomeVideos(db, lea, true)
  const jazz = add(lea, "Lea Jazz 10-03-2020.mkv", "Lea Jazz", "2020-03-10")
  const all = catalogQuery(db, { ...DEFAULT_STATE, group: false })
  assert.deepEqual(all.items.map((i) => i.id), [gig])
  // A search still finds it.
  const found = catalogQuery(db, { ...DEFAULT_STATE, group: false, q: "lea jazz" })
  assert.deepEqual(found.items.map((i) => i.id), [jazz])
  assert.equal(found.items[0].home, true)
  assert.deepEqual(listBands(db).map((b) => b.artistKey), ["metallica"])
  // One playlist per Home videos folder, named after it; hand-typed ones elsewhere in "Home videos".
  const wedding = add(concerts, "Wedding.mkv", "Wedding")
  setContentType(db, wedding, "home")
  assert.deepEqual(homeLists(db).map((l) => [l.id, l.name, l.ids]), [[`home-${lea}`, "Lea", [jazz]], [HOME_VIDEOS_ID, null, [wedding]]])
  assert.deepEqual(playlistView(db, `home-${lea}`)!.entries.map((e) => e.concert.id), [jazz])
  assert.equal(playlistView(db, `home-${lea}`)!.name, "Lea")
})

test("the published copy drops home videos", () => {
  const { db, concerts, lea, add } = seed()
  add(concerts, "Metallica - Seattle 1989.mkv", "Metallica")
  setHomeVideos(db, lea, true)
  add(lea, "Lea Jazz 10-03-2020.mkv", "Lea Jazz")
  sanitizeDatabase(db)
  const left = db.prepare("SELECT scanned_artist AS a FROM concert").all() as { a: string }[]
  assert.deepEqual(left.map((r) => r.a), ["Metallica"])
})

const f = (relPath: string) => ({ name: path.posix.basename(relPath), relPath, size: 1, mtimeMs: 0 })
const weddings: DirNode = {
  name: "", relPath: "", files: [f("8 Happy Years.m4v")],
  dirs: [{ name: "VenVess", relPath: "VenVess", files: [f("VenVess/VenVess Wedding.mkv"), f("VenVess/Wedding Intro.m4v"), f("VenVess/poster.jpg")], dirs: [] }],
}

test("in a Home videos folder every video is its own item", () => {
  assert.deepEqual(recognize(weddings).map((c) => c.relPath), ["8 Happy Years.m4v", "VenVess"])
  assert.deepEqual(recognize(weddings, { eachFile: true }).map((c) => c.relPath), ["8 Happy Years.m4v", "VenVess/VenVess Wedding.mkv", "VenVess/Wedding Intro.m4v"])
})

test("a folder item hands its details to its longest video when its folder becomes Home videos", () => {
  const { db, lea, add } = seed()
  const folder = insertConcert(db, { source_id: lea, rel_path: "VenVess", kind: "folder", scanned_artist: "VenVess", scanned_date: null, scanned_venue: null, scanned_city: null, format: "MKV", media_type: "video", total_bytes: 2, duration_seconds: 11000, quality: null, now: NOW })
  replaceMediaFiles(db, folder, [
    { rel_path: "VenVess/Wedding Intro.m4v", format: "M4V", bytes: 1, duration_seconds: 300 },
    { rel_path: "VenVess/VenVess Wedding.mkv", format: "MKV", bytes: 1, duration_seconds: 11000 },
  ])
  db.prepare("UPDATE concert SET artist_override = 'Ven & Vess Wedding' WHERE id = ?").run(folder)
  void add
  assert.equal(adoptFoldersAsFiles(db, lea, recognize(weddings, { eachFile: true }).map((c) => c.relPath)), 1)
  const c = getConcert(db, folder)!
  assert.equal(c.rel_path, "VenVess/VenVess Wedding.mkv")
  assert.equal(c.kind, "file")
  assert.equal(c.artist_override, "Ven & Vess Wedding")
})

test("no Home row shows a home video, Continue watching and My list included", () => {
  const { db, concerts, lea, add } = seed()
  const gig = add(concerts, "Metallica - Seattle 1989.mkv", "Metallica")
  setHomeVideos(db, lea, true)
  const jazz = add(lea, "Lea Jazz 10-03-2020.mkv", "Lea Jazz")
  for (const id of [gig, jazz]) {
    reportProgress(db, id, { fileId: null, positionSeconds: 200, playedSeconds: 200, durationSeconds: 600 })
    addToList(db, id)
  }
  const shelves = homeShelves(db)
  assert.ok(shelves.find((s) => s.id === "continue")!.items.some((i) => i.id === gig))
  for (const s of shelves) assert.ok(!s.items.some((i) => i.id === jazz), s.id)
  // The My list page still has it.
  assert.ok(catalogQuery(db, { ...DEFAULT_STATE, group: false, list: true }).items.some((i) => i.id === jazz))
})
