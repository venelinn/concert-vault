import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { openDatabase } from "../../src/lib/db/connection.ts"
import { insertConcert, replaceMediaFiles, setNotes } from "../../src/lib/db/concerts.ts"
import { insertSource } from "../../src/lib/db/sources.ts"
import { catalogQuery, publishedItems } from "../../src/lib/db/queries.ts"
import { queryPublished } from "../../src/lib/publish/catalog.ts"
import { privacyScan, privateNeedles, referencedArtwork, sanitizeDatabase } from "../../src/lib/publish/sanitize.ts"
import { parseCatalogState } from "../../src/lib/search/url-state.ts"

function seed() {
  const db = openDatabase(path.join(mkdtempSync(path.join(tmpdir(), "cv-pub-")), "t.db"))
  const a = insertSource(db, { path: "/Volumes/8TB/Secret Shows", name: "Big Drive" })
  const b = insertSource(db, { path: "/Users/me/Concerts", name: "Laptop" })
  let n = 0
  const add = (src: string, artist: string | null, date: string | null, venue: string | null, media: "audio" | "video", title: string | null = null) => {
    n++
    const id = insertConcert(db, { source_id: src, rel_path: `${artist} ${date} ${n}`, kind: "folder", scanned_artist: artist, scanned_date: date, scanned_venue: venue, scanned_city: null, format: "MKV", media_type: media, total_bytes: 1, duration_seconds: null, quality: null, now: `2026-01-${String(10 + (n % 7)).padStart(2, "0")}T00:00:00.000Z` })
    if (title) db.prepare("UPDATE concert SET title = ? WHERE id = ?").run(title, id)
    return id
  }
  const ghost = add(a, "Ghost", "2024", "Rite Here Rite Now", "video", "Rite Here Rite Now (Film)")
  add(a, "The Rolling Stones", "1972-07-26", "MSG", "audio")
  add(b, "Adele", "2021", "One Night Only", "video")
  add(b, "Ghost", "2019", "Ceremony and Devotion", "video")
  add(b, "ghost", "2019-05", null, "audio")
  add(a, null, null, "untitled bootleg", "audio")
  add(a, "Émilie Simon", "2006-03-01", "Olympia", "video", "émilie simon live")
  add(b, "Pink Floyd", "1994", "Pulse", "video", "PULSE")
  add(b, "Pink Floyd", "1994", "Earls Court", "audio")
  add(a, "adele", null, "Royal Albert Hall", "video")
  replaceMediaFiles(db, ghost, [{ rel_path: "Ghost 2024 1/Ghost - Rite Here Rite Now.2160p.mkv", format: "MKV", bytes: 1, duration_seconds: null, mtime: "x" }] as never)
  setNotes(db, ghost, "Front row!")
  db.prepare("INSERT INTO artist_lookup (artist_key, id, display_name, state, query, pinned, genre) VALUES ('ghost','g','Ghost','matched','Ghost',0,'Hard Rock'), ('adele','a','Adele','matched','Adele',0,'Pop'), ('pink floyd','p','Pink Floyd','matched','Pink Floyd',0,'Progressive Rock')").run()
  return db
}

const STATES = [
  {}, { group: "0" }, { sort: "artist" }, { sort: "artist", dir: "desc", group: "0" }, { sort: "title" }, { sort: "title", dir: "desc", group: "0" },
  { sort: "added" }, { sort: "added", dir: "asc", group: "0" }, { sort: "date", dir: "asc" }, { q: "ghost" }, { q: "emilie" }, { q: "pink 1994", group: "0" },
  { genre: "hard rock" }, { genre: "Progressive Rock", group: "0" }, { genre: ["Pop", "hard rock"] }, { decade: "2020" }, { decade: ["2010", "1970"], group: "0" },
  { quality: "hd" }, { quality: ["4k", "fhd", "sd"], genre: "Pop" }, { media: "audio" }, { media: "video", sort: "artist" }, { q: "zzz" },
]

test("the browser catalog returns the same concerts, order and group counts as the SQL query", () => {
  const db = seed()
  const all = publishedItems(db)
  for (const params of STATES) {
    for (const pageSize of [60, 3]) {
      for (const page of ["1", "2"]) {
        const state = parseCatalogState({ ...params, page })
        const sql = catalogQuery(db, state, pageSize)
        const js = queryPublished(all, state, pageSize)
        const label = JSON.stringify({ ...params, page, pageSize })
        assert.deepEqual(js.items.map((i) => [i.id, i.groupCount]), sql.items.map((i) => [i.id, i.groupCount]), label)
        assert.deepEqual([js.total, js.concerts, js.page, js.pageCount], [sql.total, sql.concerts, sql.page, sql.pageCount], label)
      }
    }
  }
})

test("sanitizing a copy removes paths, source names and file names but keeps notes", () => {
  const db = seed()
  const needles = privateNeedles(db)
  assert.ok(needles.includes("/Volumes/8TB/Secret Shows") && needles.includes("Big Drive") && needles.includes("Ghost - Rite Here Rite Now.2160p.mkv"))
  db.prepare("INSERT INTO watchlist_entry (concert_id, added_at) SELECT id, 'now' FROM concert LIMIT 2").run()
  db.prepare("INSERT INTO playback_progress (concert_id, position_seconds, played_seconds, updated_at) SELECT id, 60, 60, 'now' FROM concert LIMIT 2").run()
  sanitizeDatabase(db)
  const dump = JSON.stringify([
    db.prepare("SELECT * FROM source").all(),
    db.prepare("SELECT * FROM concert").all(),
    db.prepare("SELECT * FROM media_file").all(),
    db.prepare("SELECT * FROM setting").all(),
  ])
  for (const n of needles) assert.ok(!dump.includes(n), n)
  assert.ok(dump.includes("Front row!"))
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM watchlist_entry").get() as { n: number }).n, 0) // My list is private
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM playback_progress").get() as { n: number }).n, 0) // so is what was watched
  // The setlist survives as cleaned titles only.
  assert.deepEqual((db.prepare("SELECT rel_path, bytes FROM media_file").all() as { rel_path: string; bytes: number }[]).map((r) => [r.rel_path, r.bytes]), [["001. Ghost - Rite Here Rite Now.2160p", 0]])
  assert.equal(catalogQuery(db, parseCatalogState({})).concerts, 10) // still a working catalog
})

test("privacy scan finds leaks (also JSON-escaped) and artwork references are collected", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "cv-out-"))
  mkdirSync(path.join(dir, "concerts"))
  writeFileSync(path.join(dir, "index.html"), '<img src="/art/0d2b1e3a-1111-4222-8333-444455556666/sm?v=1">')
  writeFileSync(path.join(dir, "concerts", "x.txt"), 'self.__next_f.push(["\\/Volumes\\/8TB\\/Secret Shows"])')
  const hits = await privacyScan(dir, ["/Volumes/8TB/Secret Shows", "Laptop"])
  assert.deepEqual(hits.map((h) => h.file), [path.join("concerts", "x.txt")])
  assert.deepEqual([...(await referencedArtwork(dir))], ["0d2b1e3a-1111-4222-8333-444455556666/sm"])
})
