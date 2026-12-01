import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { exportCatalog, exportCatalogJson } from "../../src/lib/backup/export.ts"
import { importCatalog } from "../../src/lib/backup/import.ts"
import { openDatabase } from "../../src/lib/db/connection.ts"
import { insertConcert, replaceMediaFiles, setNotes, setOverrides } from "../../src/lib/db/concerts.ts"
import { insertSource } from "../../src/lib/db/sources.ts"
import { addToList, listIds } from "../../src/lib/db/watchlist.ts"
import { getProgress, reportProgress } from "../../src/lib/db/progress.ts"

const fresh = () => openDatabase(path.join(mkdtempSync(path.join(tmpdir(), "cv-bk-")), "t.db"))

function seed() {
  const db = fresh()
  const s = insertSource(db, { path: "/Volumes/A/Shows", name: "It's A" })
  const c = insertConcert(db, { source_id: s, rel_path: "Radiohead - 1997-06-28 - Glastonbury", kind: "folder", scanned_artist: "Radiohead", scanned_date: "1997-06-28", scanned_venue: "Glastonbury", scanned_city: null, format: "FLAC", media_type: "audio", total_bytes: 7, duration_seconds: 61.5, quality: null })
  replaceMediaFiles(db, c, [{ rel_path: "Radiohead - 1997-06-28 - Glastonbury/01 Lucky.flac", format: "FLAC", bytes: 7, duration_seconds: 61.5, mtime: "2026-01-01T00:00:00.000Z" }] as never)
  setNotes(db, c, "Best 'Paranoid Android'.")
  setOverrides(db, c, { venue: "Pyramid Stage" })
  db.prepare("INSERT INTO artist_lookup (artist_key, id, display_name, state, query, pinned, genre) VALUES ('radiohead','5e0f0000-0000-4000-8000-000000000001','Radiohead','matched','Radiohead',1,'Alt')").run()
  db.prepare(`INSERT INTO artwork (id, concert_id, artist_key, origin, role, source_ref, cache_key, width, height, dominant_color, placeholder, rank, created_at)
              VALUES ('c7710000-0000-4000-8000-000000000001', ?, NULL, 'folder', 'poster', 'folder.jpg', 'c7710000-0000-4000-8000-000000000001', 10, 15, '#2b3a55', 'data:,', 1, 'now')`).run(c)
  db.prepare("UPDATE concert SET poster_artwork_id = 'c7710000-0000-4000-8000-000000000001' WHERE id = ?").run(c)
  db.prepare("INSERT INTO setting (key, value, updated_at) VALUES ('tmdb_api_key', '\"secret\"', 'now'), ('online_artwork', 'true', 'now')").run()
  return db
}

const NOW = "2026-11-29T10:00:00.000Z"
const ok = (db: ReturnType<typeof fresh>, text: string) => importCatalog(db, text, { confirm: true, pathExists: () => true })

test("export → import into an empty database → identical export, ids kept, no TMDb key", () => {
  const a = seed()
  const json = exportCatalogJson(a, NOW)
  assert.ok(!json.includes("secret"))
  const b = fresh()
  const result = ok(b, json)
  assert.ok(result.ok && result.imported)
  assert.equal(exportCatalogJson(b, NOW), json)
  const file = exportCatalog(b, NOW)
  assert.equal(file.tables.concert[0].notes, "Best 'Paranoid Android'.")
  assert.equal(file.tables.concert[0].venue_override, "Pyramid Stage")
  assert.equal(file.tables.artist_lookup[0].pinned, true)
})

test("dry run reports counts and offline paths without writing", () => {
  const json = exportCatalogJson(seed(), NOW)
  const b = fresh()
  const r = importCatalog(b, json, { confirm: false, pathExists: () => false })
  assert.ok(r.ok && !r.imported)
  if (r.ok) assert.deepEqual(r.summary, { sources: 1, concerts: 1, notes: 1, artwork: 1, offlineSourcePaths: ["/Volumes/A/Shows"] })
  assert.equal(exportCatalog(b).tables.concert.length, 0)
})

/** A backup file loose enough to break on purpose. */
type Loose = { formatVersion: unknown; tables: Record<string, Record<string, unknown>[]> }

const breakers: [string, (f: Loose) => void][] = [
  ["unknownVersion", (f) => (f.formatVersion = 2)],
  ["badUuid", (f) => (f.tables.concert[0].id = "nope")],
  ["duplicateId", (f) => f.tables.source.push({ ...f.tables.source[0], path: "/Other", name: "B" })],
  ["overlappingSources", (f) => f.tables.source.push({ ...f.tables.source[0], id: "6f1c0000-0000-4000-8000-000000000009", path: "/Volumes/A/Shows/Sub", name: "B" })],
  ["danglingReference", (f) => (f.tables.concert[0].poster_artwork_id = "6f1c0000-0000-4000-8000-00000000000a")],
  ["duplicateKey", (f) => f.tables.concert.push({ ...f.tables.concert[0], id: "6f1c0000-0000-4000-8000-00000000000b", poster_artwork_id: null })],
  ["badRelPath", (f) => (f.tables.concert[0].rel_path = "../escape")],
  ["badRelPath", (f) => (f.tables.media_file[0].rel_path = "/abs/x.flac")],
  ["relativeSourcePath", (f) => (f.tables.source[0].path = "relative")],
  ["twoPreferred", (f) => { f.tables.concert[0].is_preferred = true; f.tables.concert.push({ ...f.tables.concert[0], id: "6f1c0000-0000-4000-8000-00000000000c", rel_path: "other", poster_artwork_id: null }) }],
  ["artworkOwner", (f) => (f.tables.artwork[0].artist_key = "radiohead")],
  ["artworkOwner", (f) => (f.tables.artwork[0].concert_id = null)],
  ["badDate", (f) => (f.tables.concert[0].date_override = "1997-02-30")],
  ["unknownColumn", (f) => (f.tables.concert[0].hacked = 1)],
  ["missingTable", (f) => delete f.tables.artwork],
]

for (const [code, breakIt] of breakers) {
  test(`rejects: ${code}`, () => {
    const file = exportCatalog(seed(), NOW) as unknown as Loose
    breakIt(file)
    const target = seed()
    const before = exportCatalogJson(target, NOW)
    const r = ok(target, JSON.stringify(file))
    assert.ok(!r.ok, `${code} should be rejected`)
    if (!r.ok) assert.ok(r.problems.some((p) => p.code === code), JSON.stringify(r.problems))
    assert.equal(exportCatalogJson(target, NOW), before) // nothing changed
  })
}

test("rejects malformed JSON and non-backups", () => {
  const db = seed()
  const r1 = ok(db, "{ nope")
  assert.ok(!r1.ok && r1.problems[0].code === "malformedJson")
  const r2 = ok(db, JSON.stringify({ hello: 1 }))
  assert.ok(!r2.ok && r2.problems[0].code === "notBackup")
})

test("My list and progress round-trip; a backup made before they existed imports with neither", () => {
  const a = seed()
  const [concert] = listIdsOfConcerts(a)
  addToList(a, concert, "2026-11-01T00:00:00.000Z")
  const file = (a.prepare("SELECT id FROM media_file WHERE concert_id = ?").get(concert) as { id: string }).id
  reportProgress(a, concert, { fileId: file, positionSeconds: 40, playedSeconds: 40, durationSeconds: 61.5 }, "2026-11-02T00:00:00.000Z")
  const json = exportCatalogJson(a, NOW)
  const b = fresh()
  assert.ok(ok(b, json).ok)
  assert.deepEqual(listIds(b), [concert])
  assert.equal(getProgress(b, concert)?.position_seconds, 40)
  assert.equal(exportCatalogJson(b, NOW), json)

  const old = JSON.parse(json) as { tables: Record<string, unknown> }
  delete old.tables.watchlist_entry
  delete old.tables.playback_progress
  const c = fresh()
  const result = ok(c, JSON.stringify(old))
  assert.ok(result.ok && result.imported)
  assert.deepEqual(listIds(c), [])
})

function listIdsOfConcerts(db: ReturnType<typeof fresh>): string[] {
  return (db.prepare("SELECT id FROM concert ORDER BY id").all() as { id: string }[]).map((r) => r.id)
}
