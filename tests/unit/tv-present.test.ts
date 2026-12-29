import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { openDatabase } from "../../src/lib/db/connection.ts"
import { insertConcert, replaceMediaFiles, setNotes } from "../../src/lib/db/concerts.ts"
import { insertSource } from "../../src/lib/db/sources.ts"
import { loadDetail, loadSummaries, sampleConcertIds } from "../../src/lib/tv/catalog.ts"
import { formatLabel, toDetail, toSummary } from "../../src/lib/tv/present.ts"

const SOURCE_PATH = "/Volumes/Secret Drive/Concerts"
const SOURCE_NAME = "Secret Drive"
const REL = "Ghost/2024 Rite Here Rite Now"
const NOTE = "bought from a private trader"

function seed() {
  const db = openDatabase(path.join(mkdtempSync(path.join(tmpdir(), "cv-tv-")), "t.db"))
  const sourceId = insertSource(db, { path: SOURCE_PATH, name: SOURCE_NAME })
  const id = insertConcert(db, { source_id: sourceId, rel_path: REL, kind: "folder", scanned_artist: "Ghost", scanned_date: "2024", scanned_venue: "The Forum", scanned_city: "LA", format: "MKV", media_type: "video", total_bytes: 10, duration_seconds: 7200, quality: null, now: "2026-01-01T00:00:00.000Z" })
  setNotes(db, id, NOTE)
  replaceMediaFiles(db, id, [
    { rel_path: `${REL}/02. Part two.mkv`, format: "MKV", bytes: 5, duration_seconds: 3600, quality: { videoCodec: "h264", audioCodec: "dts", audioChannels: 6 } as never },
    { rel_path: `${REL}/01. Part one.mkv`, format: "MKV", bytes: 5, duration_seconds: 3600, quality: { videoCodec: "h264", audioCodec: "dts", audioChannels: 6 } as never },
  ])
  return { db, id, sourceId }
}

test("TV responses never carry paths, source names/ids or notes (FR-010)", async () => {
  const { db, id, sourceId } = seed()
  const detail = await loadDetail(db, id)
  const summaries = loadSummaries(db, [id])
  for (const json of [JSON.stringify(detail), JSON.stringify(summaries)]) {
    for (const secret of [SOURCE_PATH, "/Volumes", SOURCE_NAME, sourceId, REL, "Part one.mkv", NOTE]) {
      assert.equal(json.includes(secret), false, `leaked ${secret}`)
    }
  }
})

test("detail plays files in natural order, by id, and an offline source makes it unavailable", async () => {
  const { db, id } = seed()
  const detail = await loadDetail(db, id)
  assert.ok(detail)
  assert.equal(detail.available, false) // /Volumes/Secret Drive isn't mounted
  assert.equal(detail.playlist.length, 2)
  assert.match(detail.playlist[0].url, /^media\/[0-9a-f-]{36}$/)
  assert.equal(detail.playlist[0].durationSeconds, 3600)
  assert.equal(detail.playlist[0].title, "Part one") // one file per song: the cleaned name, never the path
  assert.equal(detail.formatLabel, "MKV · H.264 · DTS 5.1")
  assert.equal(await loadDetail(db, "00000000-0000-0000-0000-000000000000"), null)
})

test("samples cover each container/codec combination once", () => {
  const { db, id } = seed()
  assert.deepEqual(sampleConcertIds(db), [id])
})

test("format label without codecs", () => {
  assert.equal(formatLabel("M2TS", undefined), "M2TS")
  assert.equal(formatLabel("MKV", { id: "x", url: "media/x", durationSeconds: null, bytes: null, container: "MKV", videoCodec: "hevc", audioCodec: null, audioChannels: 2, title: null, chapters: [] }), "MKV · HEVC · Stereo")
})

test("named chapters become the file's songs; generic ones are left out", async () => {
  const { db, id } = seed()
  const songs = JSON.stringify([
    { start: 0, end: 300, title: "Kaisarion" },
    { start: 300, end: 600, title: "Rise" },
    { start: 600, end: 900, title: "Mary on a Cross" },
  ])
  const generic = JSON.stringify([1, 2, 3].map((n) => ({ start: n * 100, end: n * 100 + 100, title: `Chapter ${n}` })))
  const files = db.prepare("SELECT id FROM media_file WHERE concert_id = ? ORDER BY rel_path").all(id) as { id: string }[]
  db.prepare("UPDATE media_file SET chapters = ? WHERE id = ?").run(songs, files[0].id)
  db.prepare("UPDATE media_file SET chapters = ? WHERE id = ?").run(generic, files[1].id)
  const detail = await loadDetail(db, id)
  assert.deepEqual(detail?.playlist[0].chapters, [
    { start: 0, title: "Kaisarion" },
    { start: 300, title: "Rise" },
    { start: 600, title: "Mary on a Cross" },
  ])
  assert.deepEqual(detail?.playlist[1].chapters, [])
})

test("cards get small artwork; a concert's detail keeps the large backdrop and logo", async () => {
  const { db, id } = seed()
  const [item] = (await import("../../src/lib/db/queries.ts")).catalogItemsByIds(db, [id])
  const view = (vid: string) => ({ id: vid, version: "1", placeholder: "", dominantColor: "#000000", origin: "user", role: "backdrop" }) as never
  const art = { poster: view("p"), backdrop: view("b"), logo: view("l") }
  const summary = toSummary(item, art)
  assert.equal(summary.backdrop, "art/b/sm?v=1")
  assert.equal(summary.logo, "art/l/sm?v=1")
  const detail = toDetail({ item, plot: null, available: true, ...art, playlist: [] })
  assert.equal(detail.backdrop, "art/b/lg?v=1")
  assert.equal(detail.logo, "art/l/lg?v=1")
})

test("a concert's detail carries its members row with 480 px photos (spec 017)", async () => {
  const { db, id } = seed()
  const [item] = (await import("../../src/lib/db/queries.ts")).catalogItemsByIds(db, [id])
  const photo = { id: "m1", version: "7", placeholder: "", dominantColor: "#000000", origin: "online", role: "poster" } as never
  const member = (mid: string, name: string, p: unknown = null) => ({ id: mid, name, roles: ["guitar"], photo: p as never, initials: "X", tone: 2, years: null })
  const detail = toDetail({ item, plot: null, available: true, poster: null, backdrop: null, playlist: [], members: { kind: "lineup", list: [member("m1", "Ed O'Brien", photo), member("m2", "Thom Yorke")], more: 3 } })
  assert.deepEqual(detail.members, {
    kind: "lineup",
    list: [
      { id: "m1", name: "Ed O'Brien", roles: ["guitar"], photo: "art/m1/lg?v=7", initials: "X", tone: 2 },
      { id: "m2", name: "Thom Yorke", roles: ["guitar"], photo: null, initials: "X", tone: 2 },
    ],
    more: 3,
  })
  assert.equal(toDetail({ item, plot: null, available: true, poster: null, backdrop: null, playlist: [] }).members, null)
  assert.equal((await loadDetail(db, id))?.members, null)
})
