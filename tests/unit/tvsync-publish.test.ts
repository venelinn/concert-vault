import assert from "node:assert/strict"
import { mkdtempSync, readdirSync, readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { openDatabase } from "../../src/lib/db/connection.ts"
import { insertConcert, replaceMediaFiles, setNotes } from "../../src/lib/db/concerts.ts"
import { insertSource } from "../../src/lib/db/sources.ts"
import { findLeaks } from "../../src/lib/tvsync/scan.ts"
import { publish, writeSnapshot, type Manifest } from "../../src/lib/tvsync/publish.ts"
import type { NasCatalog } from "../../src/lib/tvsync/snapshot.ts"

const tmp = (p: string) => mkdtempSync(path.join(tmpdir(), p))
const manifestOf = (dir: string) => JSON.parse(readFileSync(path.join(dir, "manifest.json"), "utf8")) as Manifest
const catalog = (n: number): NasCatalog => ({ featuredId: null, featuredIds: [], genres: [], sounds: [], shelves: [], playlists: [], concerts: Array.from({ length: n }, (_, i) => ({ id: `c${i}` })) as never })

function sources() {
  const dir = tmp("cv-src-")
  const a = path.join(dir, "a.webp")
  const b = path.join(dir, "b.webp")
  writeFileSync(a, "AAAA")
  writeFileSync(b, "BBBBBB")
  return { a, b }
}

test("writes files, then a manifest listing every one of them", async () => {
  const out = tmp("cv-sync-")
  const { a, b } = sources()
  const r = await writeSnapshot(out, catalog(2), new Map([["art/x-1-sm.webp", a], ["art/y-1-lg.webp", b]]), {}, new Date("2026-12-01T10:00:00Z"))
  const m = manifestOf(out)
  assert.equal(r.changed, true)
  assert.equal(m.format, 1)
  assert.equal(m.version, "2026-12-01T10:00:00.000Z")
  assert.deepEqual(m.files.map((f) => f.path).sort(), [m.catalog, "art/x-1-sm.webp", "art/y-1-lg.webp"].sort())
  for (const f of m.files) assert.equal(readFileSync(path.join(out, f.path)).length, f.size)
  assert.deepEqual(readdirSync(out).filter((n) => n.endsWith(".tmp")), [])
})

test("an unchanged snapshot writes nothing and keeps its version", async () => {
  const out = tmp("cv-sync-")
  const { a } = sources()
  const files = new Map([["art/x-1-sm.webp", a]])
  const first = await writeSnapshot(out, catalog(1), files, {}, new Date("2026-12-01T10:00:00Z"))
  const second = await writeSnapshot(out, catalog(1), files, {}, new Date("2026-12-01T11:00:00Z"))
  assert.equal(second.changed, false)
  assert.equal(second.written, 0)
  assert.equal(manifestOf(out).version, first.version)
})

test("old files go only once two newer manifests no longer use them", async () => {
  const out = tmp("cv-sync-")
  const { a, b } = sources()
  await writeSnapshot(out, catalog(1), new Map([["art/old-1-sm.webp", a]]))
  await writeSnapshot(out, catalog(2), new Map([["art/new-1-sm.webp", b]]))
  // The previous manifest still references the old file: a TV may be downloading it.
  assert.ok(existsSync(path.join(out, "art/old-1-sm.webp")))
  await writeSnapshot(out, catalog(3), new Map([["art/new-1-sm.webp", b]]))
  assert.ok(!existsSync(path.join(out, "art/old-1-sm.webp")))
  assert.equal(readdirSync(out).filter((n) => n.startsWith("catalog-")).length, 2)
})

test("never writes outside the sync folder and leaves unrelated files alone", async () => {
  const out = tmp("cv-sync-")
  mkdirSync(path.join(out, "viewing"))
  writeFileSync(path.join(out, "viewing/tv-1.json"), "{}")
  const { a } = sources()
  await assert.rejects(writeSnapshot(out, catalog(1), new Map([["../escape.webp", a]])), /outside the sync folder/)
  assert.ok(!existsSync(path.join(path.dirname(out), "escape.webp")))
  await writeSnapshot(out, catalog(1), new Map([["art/x-1-sm.webp", a]]))
  await writeSnapshot(out, catalog(2), new Map())
  await writeSnapshot(out, catalog(3), new Map())
  assert.ok(existsSync(path.join(out, "viewing/tv-1.json")))
})

test("the scan flags Mac paths, folder-style source names and secret keys, not NAS locations", () => {
  const src = [{ path: "/Volumes/disk/Music Video/HD", name: "HD" }]
  assert.deepEqual(findLeaks({ a: "/Volumes/disk/x.mkv" }, src).map((l) => l.reason), ["Mac path"])
  assert.deepEqual(findLeaks({ notes: "x", token: "y" }, src).map((l) => l.reason), ["forbidden key", "forbidden key"])
  assert.deepEqual(findLeaks({ title: "HD" }, src), [])
  assert.deepEqual(findLeaks({ p: { location: "disk/Music Video/HD/x.mkv" } }, src), [])
  assert.deepEqual(findLeaks({ p: { location: "/Volumes/disk/x.mkv" } }, src).map((l) => l.reason), ["Mac path in location"])
})

test("published from a real catalog: no Mac path, source name or notes; NAS locations only for SMB sources", async () => {
  const db = openDatabase(path.join(tmp("cv-db-"), "t.db"))
  const SOURCE = "/Volumes/Secret Drive/Concerts"
  const sourceId = insertSource(db, { path: SOURCE, name: "Secret Drive" })
  const id = insertConcert(db, { source_id: sourceId, rel_path: "Ghost/2024", kind: "folder", scanned_artist: "Ghost", scanned_date: "2024", scanned_venue: "The Forum", scanned_city: "LA", format: "MKV", media_type: "video", total_bytes: 10, duration_seconds: 7200, quality: null, now: "2026-01-01T00:00:00.000Z" })
  setNotes(db, id, "bought from a private trader")
  replaceMediaFiles(db, id, [{ rel_path: "Ghost/2024/show.mkv", format: "MKV", bytes: 5, duration_seconds: 7200, quality: null as never }])

  const onNas = tmp("cv-sync-")
  await publish(db, onNas, [{ share: "media", mountPoint: "/Volumes/Secret Drive" }])
  const text = readFileSync(path.join(onNas, manifestOf(onNas).catalog), "utf8")
  for (const secret of ["/Volumes", "Secret Drive", "private trader"]) assert.equal(text.includes(secret), false, `leaked ${secret}`)
  const concert = JSON.parse(text).concerts[0]
  assert.equal(concert.playlist[0].location, "media/Concerts/Ghost/2024/show.mkv")
  assert.equal(concert.playlist[0].url, undefined)
  assert.equal(concert.available, true)

  // A catalog that would carry a note's text is refused.
  const { buildCatalog } = await import("../../src/lib/tvsync/snapshot.ts")
  const built = await buildCatalog(db, [])
  assert.ok(!JSON.stringify(built.catalog).toLowerCase().includes("trader"))

  const offNas = tmp("cv-sync-")
  await publish(db, offNas, [])
  const local = JSON.parse(readFileSync(path.join(offNas, manifestOf(offNas).catalog), "utf8")).concerts[0]
  assert.equal(local.playlist[0].location, null)
  assert.equal(local.available, false)
})

test("a note that only repeats its concert's own title doesn't block publishing; a private one does", async () => {
  const db = openDatabase(path.join(tmp("cv-db-"), "t.db"))
  const sourceId = insertSource(db, { path: "/Volumes/Drive/Concerts", name: "Drive" })
  const id = insertConcert(db, { source_id: sourceId, rel_path: "Mariah", kind: "folder", scanned_artist: "Mariah Carey", scanned_date: "2021", scanned_venue: "Mariah's Christmas The Magic Continues", scanned_city: null, format: "MKV", media_type: "video", total_bytes: 10, duration_seconds: 3600, quality: null, now: "2026-01-01T00:00:00.000Z" })
  replaceMediaFiles(db, id, [{ rel_path: "Mariah/show.mkv", format: "MKV", bytes: 5, duration_seconds: 3600, quality: null as never }])
  setNotes(db, id, "Mariah's Christmas The Magic Continues")
  await publish(db, tmp("cv-sync-"), [])

  // Another concert whose note's text turns up in the catalog (here: in the first one's show) is still refused.
  const other = insertConcert(db, { source_id: sourceId, rel_path: "Other", kind: "folder", scanned_artist: "Other Band", scanned_date: "2020", scanned_venue: "Somewhere", scanned_city: null, format: "MKV", media_type: "video", total_bytes: 10, duration_seconds: 3600, quality: null, now: "2026-01-01T00:00:00.000Z" })
  replaceMediaFiles(db, other, [{ rel_path: "Other/show.mkv", format: "MKV", bytes: 5, duration_seconds: 3600, quality: null as never }])
  setNotes(db, other, "The Magic Continues")
  await assert.rejects(publish(db, tmp("cv-sync-"), []), /forbidden value/)
})

test("the TV catalog settings can be saved (schema allows the keys)", async () => {
  const { saveSetting, getSettings } = await import("../../src/lib/db/settings.ts")
  const db = openDatabase(path.join(tmp("cv-db-"), "t.db"))
  saveSetting(db, "nas_sync_folder", "/Volumes/ConcertVaultTV")
  saveSetting(db, "nas_publish", true)
  assert.equal(getSettings(db).nas_sync_folder, "/Volumes/ConcertVaultTV")
  assert.equal(getSettings(db).nas_publish, true)
})
