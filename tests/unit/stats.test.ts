import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { upsertConcertArtwork } from "../../src/lib/artwork/repo.ts"
import { openDatabase } from "../../src/lib/db/connection.ts"
import { getConcert, insertConcert, replaceMediaFiles } from "../../src/lib/db/concerts.ts"
import { catalogQuery } from "../../src/lib/db/queries.ts"
import { insertSource } from "../../src/lib/db/sources.ts"
import { parseCatalogState, serializeCatalogState } from "../../src/lib/search/url-state.ts"
import { concertIdsMissing, libraryStats, MISSING_KEYS } from "../../src/lib/stats/library.ts"

function seed() {
  const db = openDatabase(path.join(mkdtempSync(path.join(tmpdir(), "cv-stats-")), "t.db"))
  const src = insertSource(db, { path: "/a", name: "A" })
  let n = 0
  const add = (artist: string | null, date: string | null, venue: string | null, quality: object | null = null) =>
    insertConcert(db, {
      source_id: src, rel_path: `c${++n}`, kind: "folder", scanned_artist: artist, scanned_date: date, scanned_venue: venue, scanned_city: null,
      format: "MKV", media_type: "video", total_bytes: 2e9, duration_seconds: 3600, quality: quality ? JSON.stringify(quality) : null,
    })
  const cover = (concertId: string) =>
    upsertConcertArtwork(db, { concertId, origin: "online", role: "poster", sourceRef: `https://x/${concertId}`, sourceSize: null, sourceMtime: null, rank: 0 }, { width: 10, height: 15, dominantColor: "#000000", placeholder: "x" } as never)
  const band = (name: string) => {
    const key = getConcertKey(db, name)
    db.prepare("INSERT INTO artist_lookup (artist_key, id, display_name, state, pinned, query, looked_up_at, genre) VALUES (?, ?, ?, 'matched', 0, ?, '2026-01-01', 'Rock')").run(key, `l-${key}`, name, name)
  }
  return { db, add, cover, band }
}

function getConcertKey(db: ReturnType<typeof openDatabase>, artist: string): string {
  const row = db.prepare("SELECT artist_key FROM concert WHERE scanned_artist = ? AND artist_key IS NOT NULL LIMIT 1").get(artist) as { artist_key: string }
  return row.artist_key
}

test("counts complete concerts and each missing detail", () => {
  const { db, add, cover, band } = seed()
  const full = add("Pink Floyd", "1994-10-20", "Earls Court", { resolution: "Full HD", hdr: null, atmos: true, dtsx: false, channels: "5.1", lossless: true, hiRes: false, bitDepth: 24, sampleRate: 48000 })
  const noCover = add("Pink Floyd", "1988-08-19", "Nassau Coliseum")
  const bare = add(null, null, null)
  cover(full)
  catalogQuery(db, parseCatalogState({})) // derives artist keys
  band("Pink Floyd")
  replaceMediaFiles(db, full, ["01. Shine On.mkv", "02. Learning to Fly.mkv", "03. High Hopes.mkv"].map((rel_path) => ({ rel_path, format: "MKV", bytes: 1, duration_seconds: 300 })))

  const s = libraryStats(db)
  assert.equal(s.concerts, 3)
  assert.equal(s.artists, 1)
  assert.equal(s.complete, 1)
  assert.deepEqual(s.missing, { artist: 1, date: 1, venue: 1, city: 3, cover: 2, band: 1, setlist: 2, files: 0 })
  assert.deepEqual(s.decades, [{ label: "1980s", count: 1 }, { label: "1990s", count: 1 }])
  assert.deepEqual(s.resolution, [{ label: "HD", count: 1 }]) // Full HD shows as HD
  assert.deepEqual(s.highlights.map((h) => h.key), ["atmos", "surround", "lossless"])
  assert.equal(s.seconds, 3 * 3600)
  assert.ok(getConcert(db, bare))
  assert.deepEqual(new Set(concertIdsMissing(db, "cover")), new Set([noCover, bare]))
  assert.deepEqual(concertIdsMissing(db, "incomplete").sort(), [noCover, bare].sort())
})

test("the catalog's missing= filter lists exactly the concerts the Stats page counts", () => {
  const { db, add, cover } = seed()
  const a = add("Wilco", "2004-06-12", "Chicago")
  add("Wilco", null, null)
  add(null, "2001-01-01", null)
  cover(a)
  const stats = libraryStats(db)
  for (const key of MISSING_KEYS) {
    const state = parseCatalogState(Object.fromEntries(new URLSearchParams(serializeCatalogState({ missing: key, group: false }))))
    assert.equal(state.missing, key)
    assert.equal(catalogQuery(db, state).concerts, stats.missing[key], key)
  }
  assert.equal(catalogQuery(db, parseCatalogState({ missing: "incomplete" })).concerts, stats.concerts - stats.complete)
  assert.equal(parseCatalogState({ missing: "nonsense" }).missing, null)
})

test("cities: ranked by concerts, spellings folded together; a missing city doesn't make a concert incomplete", () => {
  const { db, add, cover, band } = seed()
  const ids = [add("Muse", "2013-06-01", "Stadium"), add("Muse", "2013-06-02", "Arena"), add("Muse", "2013-06-03", "Hall"), add("Muse", "2013-06-04", "Club")]
  const setCity = (id: string, city: string) => db.prepare("UPDATE concert SET scanned_city = ? WHERE id = ?").run(city, id)
  setCity(ids[0], "London")
  setCity(ids[1], "london ")
  setCity(ids[2], "Paris")
  for (const id of ids) cover(id)
  catalogQuery(db, parseCatalogState({}))
  band("Muse")
  const s = libraryStats(db)
  assert.deepEqual(s.cities, [{ label: "London", count: 2 }, { label: "Paris", count: 1 }])
  assert.equal(s.withCity, 3)
  assert.equal(s.missing.city, 1)
  assert.equal(s.complete, 4)
  assert.deepEqual(concertIdsMissing(db, "city"), [ids[3]])
})

test("an ignored gap leaves the missing list and the count, shows in the ignored list, and comes back", async () => {
  const { setDetailIgnored } = await import("../../src/lib/db/missing-ignore.ts")
  const { db, add } = seed()
  const home = add("Lea", "2020-03-10", null)
  const other = add("Lea", "2021-01-01", null)
  catalogQuery(db, parseCatalogState({}))

  setDetailIgnored(db, home, "venue", true)
  const s = libraryStats(db)
  assert.equal(s.missing.venue, 1)
  assert.equal(s.ignored.venue, 1)
  assert.deepEqual(concertIdsMissing(db, "venue"), [other])
  assert.deepEqual(concertIdsMissing(db, "venue", { ignored: true }), [home])
  assert.deepEqual(catalogQuery(db, parseCatalogState({ missing: "venue", ignored: "1", group: "0" })).items.map((i) => i.id), [home])
  assert.equal(serializeCatalogState({ missing: "venue", ignored: true }), "missing=venue&ignored=1")
  assert.equal(parseCatalogState({ ignored: "1" }).ignored, false) // only with a missing= filter

  setDetailIgnored(db, home, "venue", false)
  assert.equal(libraryStats(db).missing.venue, 2)
})
