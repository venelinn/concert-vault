import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { openDatabase } from "../../src/lib/db/connection.ts"
import { insertConcert } from "../../src/lib/db/concerts.ts"
import { insertSource } from "../../src/lib/db/sources.ts"
import {
  addItem,
  allPlaylistRecords,
  applyPlaylistRecord,
  createPlaylist,
  deletePlaylist,
  getPlaylist,
  listPlaylists,
  moveItem,
  parsePlaylistRecord,
  removeItem,
} from "../../src/lib/db/playlists.ts"
import { applyChange } from "../../src/lib/tvsync/merge.ts"
import { concertSongs, findSong } from "../../src/lib/playlists/songs.ts"

const T = (n: number) => `2026-01-0${n}T00:00:00.000Z`

function seed() {
  const db = openDatabase(path.join(mkdtempSync(path.join(tmpdir(), "cv-pl-")), "t.db"))
  const s = insertSource(db, { path: "/x", name: "X" })
  const add = (artist: string, seconds: number) =>
    insertConcert(db, { source_id: s, rel_path: artist, kind: "folder", scanned_artist: artist, scanned_date: "2024", scanned_venue: null, scanned_city: null, format: "MKV", media_type: "video", total_bytes: 1, duration_seconds: seconds, quality: null, now: T(1) })
  return { db, a: add("A", 3600), b: add("B", 1800) }
}

test("create, add concerts and songs once each, in order; totals and cover", () => {
  const { db, a, b } = seed()
  const id = createPlaylist(db, "  Blues   nights ", null, undefined, T(1))
  assert.equal(addItem(db, id, { concertId: a }, T(2)), true)
  assert.equal(addItem(db, id, { concertId: a }, T(2)), false) // FR-003
  assert.equal(addItem(db, id, { concertId: b, fileId: "f1", songKey: "the thrill is gone", title: "The Thrill Is Gone", start: 100, seconds: 300 }, T(3)), true)
  assert.equal(addItem(db, id, { concertId: b, fileId: "f1", songKey: "the thrill is gone", title: "The Thrill Is Gone", start: 101, seconds: 300 }, T(3)), false)
  assert.equal(addItem(db, id, { concertId: "00000000-0000-4000-8000-000000000000" }), false)
  const [p] = listPlaylists(db)
  assert.equal(p.name, "Blues nights")
  assert.equal(p.count, 2)
  assert.equal(p.seconds, 3900)
  assert.deepEqual(p.coverIds, [a, b])
  assert.equal(p.updatedAt, T(3))
})

test("move and remove", () => {
  const { db, a, b } = seed()
  const id = createPlaylist(db, "X")
  addItem(db, id, { concertId: a })
  addItem(db, id, { concertId: b })
  assert.equal(moveItem(db, id, 1, 0), true)
  assert.deepEqual(getPlaylist(db, id)!.items.map((i) => i.concertId), [b, a])
  assert.equal(removeItem(db, id, { concertId: b }), true)
  assert.deepEqual(getPlaylist(db, id)!.items.map((i) => i.concertId), [a])
})

test("deleting a concert removes its entries; deleting a playlist hides it but keeps a tombstone", () => {
  const { db, a, b } = seed()
  const id = createPlaylist(db, "X")
  addItem(db, id, { concertId: a })
  addItem(db, id, { concertId: b })
  db.prepare("DELETE FROM concert WHERE id = ?").run(a)
  assert.deepEqual(getPlaylist(db, id)!.items.map((i) => i.concertId), [b])
  deletePlaylist(db, id, T(5))
  assert.equal(getPlaylist(db, id), null)
  assert.equal(listPlaylists(db).length, 0)
  assert.equal(allPlaylistRecords(db)[0].deletedAt, T(5))
})

test("a TV's whole playlist: newest wins, deletions stick", () => {
  const { db, a, b } = seed()
  const id = createPlaylist(db, "Mac", null, undefined, T(3))
  // Older than the Mac's change: ignored.
  assert.equal(applyPlaylistRecord(db, { id, name: "Old TV", updatedAt: T(2), items: [{ concertId: a }] }), false)
  assert.equal(getPlaylist(db, id)!.name, "Mac")
  // Newer: replaces name and items.
  assert.equal(applyPlaylistRecord(db, { id, name: "TV", updatedAt: T(4), items: [{ concertId: b }, { concertId: a }] }), true)
  assert.deepEqual(getPlaylist(db, id)!.items.map((i) => i.concertId), [b, a])
  // Deleted on the Mac later: an older TV copy can't bring it back.
  deletePlaylist(db, id, T(6))
  assert.equal(applyPlaylistRecord(db, { id, name: "TV", updatedAt: T(5), items: [{ concertId: a }] }), false)
  assert.equal(getPlaylist(db, id), null)
})

test("merge: a playlist change from a TV's viewing file", () => {
  const { db, a } = seed()
  const id = "11111111-2222-4333-8444-555555555555"
  const rec = { id, name: "From TV", updatedAt: T(2), createdAt: T(2), items: [{ concertId: a }] }
  assert.equal(applyChange(db, { concertId: id, kind: "playlist", at: T(2), playlist: rec }), true)
  assert.equal(getPlaylist(db, id)!.name, "From TV")
  // Mismatched id or garbage: skipped.
  assert.equal(applyChange(db, { concertId: a, kind: "playlist", at: T(3), playlist: { ...rec, updatedAt: T(3) } }), false)
  assert.equal(parsePlaylistRecord({ id: "nope", updatedAt: T(1) }), null)
  // A collection (spec 012) ticked on an older TV with the Mac off: never becomes a playlist.
  assert.equal(applyChange(db, { concertId: "documentary", kind: "playlist", at: T(3), playlist: { id: "documentary", name: "Documentaries", updatedAt: T(3), items: [{ concertId: a }] } }), false)
  assert.equal(getPlaylist(db, "documentary"), null)
  // Deletion from the TV.
  assert.equal(applyChange(db, { concertId: id, kind: "playlist", at: T(4), playlist: { id, name: "From TV", updatedAt: T(4), deletedAt: T(4), items: [] } }), true)
  assert.equal(getPlaylist(db, id), null)
})

test("songs of a concert and finding a saved song again after chapters change", () => {
  const chapters = (list: [number, string][]) => JSON.stringify(list.map(([start, title]) => ({ start, end: null, title })))
  const files = [{ id: "f1", rel_path: "show.mkv", bytes: 1, duration_seconds: 1000, chapters: chapters([[0, "Intro"], [60, "Back in Black"], [400, "Thunderstruck"]]) }]
  const songs = concertSongs(files)
  assert.deepEqual(songs.map((s) => [s.title, s.start, s.seconds]), [["Intro", 0, 60], ["Back in Black", 60, 340], ["Thunderstruck", 400, 600]])
  // Chapters fixed later: the song moved a little and was renamed slightly.
  const fixed = concertSongs([{ ...files[0], chapters: chapters([[0, "Intro"], [72, "Back In Black (Live)"], [400, "Thunderstruck"]]) }])
  assert.equal(findSong(fixed, { fileId: "f1", songKey: "back in black", start: 60 })?.start, 72)
  assert.equal(findSong(fixed, { fileId: "f1", songKey: "highway to hell", start: 999 }), null)
  // One file per song.
  const perFile = concertSongs([
    { id: "a", rel_path: "01. Lucky.flac", bytes: 1, duration_seconds: 200, chapters: null },
    { id: "b", rel_path: "02. Creep.flac", bytes: 1, duration_seconds: 250, chapters: null },
  ])
  assert.deepEqual(perFile.map((s) => [s.fileId, s.title, s.seconds]), [["a", "Lucky", 200], ["b", "Creep", 250]])
})
