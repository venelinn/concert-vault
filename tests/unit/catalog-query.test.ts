import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { openDatabase } from "../../src/lib/db/connection.ts"
import { insertConcert } from "../../src/lib/db/concerts.ts"
import { insertSource } from "../../src/lib/db/sources.ts"
import { catalogQuery } from "../../src/lib/db/queries.ts"
import { listBands } from "../../src/lib/db/bands.ts"
import { addToList } from "../../src/lib/db/watchlist.ts"
import { parseCatalogState, serializeCatalogState } from "../../src/lib/search/url-state.ts"

function seed() {
  const db = openDatabase(path.join(mkdtempSync(path.join(tmpdir(), "cv-q-")), "t.db"))
  const s = insertSource(db, { path: "/x", name: "X" })
  const add = (artist: string, date: string, venue: string, media: "audio" | "video", added: string) =>
    insertConcert(db, { source_id: s, rel_path: `${artist}-${date}`, kind: "folder", scanned_artist: artist, scanned_date: date, scanned_venue: venue, scanned_city: null, format: "MKV", media_type: media, total_bytes: 1, duration_seconds: null, quality: null, now: added })
  const ghost = add("Ghost", "2024", "Rite Here Rite Now", "video", "2026-01-03T00:00:00.000Z")
  add("The Rolling Stones", "1972-07-26", "MSG", "audio", "2026-01-01T00:00:00.000Z")
  add("Adele", "2021", "One Night Only", "video", "2026-01-02T00:00:00.000Z")
  add("Ghost", "2019", "Ceremony and Devotion", "video", "2026-01-04T00:00:00.000Z")
  db.prepare("UPDATE concert SET title = 'Rite Here Rite Now (Film)' WHERE id = ?").run(ghost)
  db.prepare("INSERT INTO artist_lookup (artist_key, id, display_name, state, query, pinned, genre) VALUES ('ghost','g','Ghost','matched','Ghost',0,'Hard Rock'), ('adele','a','Adele','matched','Adele',0,'Pop')").run()
  db.exec("PRAGMA user_version = 0") // force the derived-field upgrade path (titles into search)
  return db
}

/** Sorting/filter tests look at every concert, so grouping is off. */
const flat = (p: Record<string, string | string[]>) => parseCatalogState({ group: "0", ...p })

const names = (r: { items: { artist: string | null; date: string | null }[] }) => r.items.map((i) => `${i.artist} ${i.date}`)

test("search matches artist, show title and venue, ignoring case and accents", () => {
  const db = seed()
  assert.deepEqual(names(catalogQuery(db, flat({ q: "film" }))), ["Ghost 2024"]) // title, after upgrade
  assert.deepEqual(names(catalogQuery(db, flat({ q: "ROLLING msg" }))), ["The Rolling Stones 1972-07-26"])
  assert.equal(catalogQuery(db, flat({ q: "100%_" })).total, 0) // LIKE wildcards are literal
})

test("sorts: newest, A–Z ignoring 'The', recently added, title", () => {
  const db = seed()
  assert.deepEqual(names(catalogQuery(db, flat({}))), ["Ghost 2024", "Adele 2021", "Ghost 2019", "The Rolling Stones 1972-07-26"])
  assert.deepEqual(names(catalogQuery(db, flat({ sort: "artist" }))).map((n) => n.split(" ")[0]), ["Adele", "Ghost", "Ghost", "The"])
  assert.deepEqual(names(catalogQuery(db, flat({ sort: "added" })))[0], "Ghost 2019")
  assert.deepEqual(names(catalogQuery(db, flat({ sort: "title" })))[0], "Ghost 2019") // "Ceremony…"
})

test("genre and media filters, plus genre facets", () => {
  const db = seed()
  const rock = catalogQuery(db, flat({ genre: "hard rock" }))
  assert.deepEqual(names(rock), ["Ghost 2024", "Ghost 2019"])
  assert.deepEqual(rock.genres, [{ genre: "Hard Rock", count: 2 }, { genre: "Pop", count: 1 }])
  assert.equal(catalogQuery(db, flat({ media: "audio" })).total, 1)
  assert.deepEqual(names(catalogQuery(db, flat({ genre: ["pop", "Hard Rock"] }))).length, 3)
  assert.deepEqual(names(catalogQuery(db, flat({ decade: "2010" }))), ["Ghost 2019"])
  assert.deepEqual(rock.decades.map((d) => d.decade), [2020, 2010, 1970])
})

test("bands group concerts by artist", () => {
  const db = seed()
  assert.deepEqual(listBands(db).map((b) => [b.name, b.concerts, b.slug]), [["Adele", 1, "adele"], ["Ghost", 2, "ghost"], ["The Rolling Stones", 1, "the-rolling-stones"]])
  assert.equal(listBands(db, "concerts")[0].name, "Ghost")
})

test("URL state: the documentary / movie filter round-trips", () => {
  assert.equal(parseCatalogState({ type: "film" }).type, "film")
  assert.equal(serializeCatalogState({ type: "film" }), "type=film")
})

test("URL state omits defaults and ignores junk", () => {
  assert.equal(serializeCatalogState(parseCatalogState({ sort: "artist", dir: "asc", q: " ghost " })), "q=ghost&sort=artist")
  assert.deepEqual(parseCatalogState({ sort: "drop table", media: "x", type: "x", page: "-3", dups: "all", missing: "x" }), { q: "", sort: "date", dir: "desc", genres: [], quality: [], sound: [], decades: [], media: null, type: null, page: 1, group: true, dups: null, view: "grid", missing: null, ignored: false, list: false })
})

test("grouped mode: one card per band with a count; ungrouped lists every concert", () => {
  const db = seed()
  const grouped = catalogQuery(db, parseCatalogState({}))
  assert.equal(grouped.total, 3) // Ghost ×2 collapses into one card
  assert.equal(grouped.concerts, 4)
  const ghost = grouped.items.find((i) => i.artist === "Ghost")
  assert.equal(ghost?.groupCount, 2)
  assert.equal(ghost?.date, "2024") // newest Ghost concert represents the band under "newest first"
  const flat = catalogQuery(db, parseCatalogState({ group: "0" }))
  assert.equal(flat.total, 4)
  assert.equal(flat.items[0].groupCount, undefined)
})

test("My list filter combines with search and sort, is never grouped, and round-trips in the URL", () => {
  const db = seed()
  const all = catalogQuery(db, flat({}))
  const byName = (artist: string, date: string) => all.items.find((i) => i.artist === artist && i.date === date)!.id
  addToList(db, byName("Ghost", "2024"))
  addToList(db, byName("Ghost", "2019"))
  addToList(db, byName("Adele", "2021"))
  const list = catalogQuery(db, parseCatalogState({ list: "1" })) // grouping left at its default (on)
  assert.equal(list.total, 3)
  assert.deepEqual(names(list), ["Ghost 2024", "Adele 2021", "Ghost 2019"])
  assert.deepEqual(names(catalogQuery(db, parseCatalogState({ list: "1", q: "ghost", sort: "date", dir: "asc" }))), ["Ghost 2019", "Ghost 2024"])
  assert.equal(serializeCatalogState(parseCatalogState({ list: "1", q: "x" })), "q=x&list=1")
  assert.equal(parseCatalogState({ list: "yes" }).list, false)
})

test("sound filter: any picked tag matches, with counts per tag (Atmos / 7.1 / 5.1 / stereo / lossless / hi-res)", () => {
  const db = seed()
  const q = (channels: string, extra: Record<string, unknown> = {}) =>
    JSON.stringify({ resolution: "Full HD", hdr: null, atmos: false, dtsx: false, channels, lossless: false, hiRes: false, bitDepth: null, sampleRate: null, ...extra })
  db.prepare("UPDATE concert SET quality = ? WHERE scanned_artist = 'Adele'").run(q("7.1", { atmos: true, lossless: true }))
  db.prepare("UPDATE concert SET quality = ? WHERE scanned_artist = 'Ghost' AND scanned_date = '2024'").run(q("5.1"))
  db.prepare("UPDATE concert SET quality = ? WHERE scanned_artist = 'The Rolling Stones'").run(q("Stereo", { lossless: true, hiRes: true }))
  assert.deepEqual(names(catalogQuery(db, flat({ sound: "atmos" }))), ["Adele 2021"])
  assert.deepEqual(names(catalogQuery(db, flat({ sound: ["51", "71"], sort: "artist" }))), ["Adele 2021", "Ghost 2024"])
  assert.deepEqual(names(catalogQuery(db, flat({ sound: "hires" }))), ["The Rolling Stones 1972-07-26"])
  const facets = catalogQuery(db, flat({})).sounds
  assert.deepEqual(facets, [
    { sound: "immersive", count: 1 }, { sound: "7.1", count: 1 }, { sound: "5.1", count: 1 }, { sound: "stereo", count: 1 },
    { sound: "lossless", count: 2 }, { sound: "hires", count: 1 },
  ])
  assert.equal(serializeCatalogState(parseCatalogState({ sound: ["51", "junk", "atmos"] })), "sound=51&sound=atmos")
})
