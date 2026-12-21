import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { applySongList, getSongList, songListRecords } from "../../src/lib/collections/repo.ts"
import { guestsOf, parseSongListRecord, songListId, songListItems, songName } from "../../src/lib/collections/song-lists.ts"
import { openDatabase } from "../../src/lib/db/connection.ts"
import { applyChange } from "../../src/lib/tvsync/merge.ts"

const T = (n: number) => `2026-01-0${n}T00:00:00.000Z`

test("guests credited in a title; the song's name without them", () => {
  assert.deepEqual(guestsOf("Bed of Roses (feat. Richie Sambora)"), ["Richie Sambora"])
  assert.deepEqual(guestsOf("When the Saints Go Marching In (feat. Solange, Richie Sambora & Terrence Howard)"), ["Solange", "Richie Sambora", "Terrence Howard"])
  assert.deepEqual(guestsOf("Wonderful Tonight [with John Mayer]"), ["John Mayer"])
  assert.deepEqual(guestsOf("Crossroads ft. Eric Clapton"), ["Eric Clapton"])
  assert.deepEqual(guestsOf("Dancing with Myself"), [])
  assert.deepEqual(guestsOf("Shine On (with vocal intro)"), [])
  assert.equal(songName("Let the Good Times Roll (feat. Richie Sambora)"), "Let the Good Times Roll")
})

test("ids are stable and records must match them", () => {
  assert.equal(songListId("guest", "Richie Sambora"), "guest-richie-sambora")
  assert.equal(songListId("song", "comfortably numb"), "song-comfortably-numb")
  const ok = { id: "guest-richie-sambora", kind: "guest", value: "Richie Sambora", name: "Songs with Richie Sambora", updatedAt: T(1) }
  assert.equal(parseSongListRecord(ok)?.value, "richie sambora")
  assert.equal(parseSongListRecord({ ...ok, id: "guest-someone-else" }), null)
  assert.equal(parseSongListRecord({ ...ok, kind: "venue" }), null)
})

test("items: every performance, oldest show first", () => {
  const s = (title: string, key: string | null, start: number) => ({ fileId: "f", title, songKey: key, start, seconds: 60 })
  const concerts = [
    { id: "new", date: "2010", artist: "A", songs: [s("Comfortably Numb", "comfortably numb", 10), s("Other (feat. Richie Sambora)", "other", 20)] },
    { id: "old", date: "1988", artist: "B", songs: [s("Comfortably Numb (Live)", "comfortably numb", 5)] },
  ]
  assert.deepEqual(songListItems("song", "comfortably numb", concerts).map((i) => i.concertId), ["old", "new"])
  assert.deepEqual(songListItems("guest", "richie sambora", concerts).map((i) => i.title), ["Other (feat. Richie Sambora)"])
})

test("newest wins; deletions stick; a TV's change merges", () => {
  const db = openDatabase(path.join(mkdtempSync(path.join(tmpdir(), "cv-sl-")), "t.db"))
  const rec = { id: "song-comfortably-numb", kind: "song" as const, value: "comfortably numb", name: "Every Comfortably Numb", updatedAt: T(2) }
  assert.equal(applySongList(db, rec), true)
  assert.equal(applySongList(db, { ...rec, name: "Older", updatedAt: T(1) }), false)
  assert.equal(getSongList(db, rec.id)?.name, "Every Comfortably Numb")
  assert.equal(applyChange(db, { concertId: rec.id, kind: "songlist", at: T(3), songList: { ...rec, updatedAt: T(3), deletedAt: T(3) } }), true)
  assert.equal(getSongList(db, rec.id), null)
  assert.equal(songListRecords(db, true).length, 1)
  assert.equal(applySongList(db, { ...rec, updatedAt: T(2) }), false)
  // Mismatched id: skipped.
  assert.equal(applyChange(db, { concertId: "song-other", kind: "songlist", at: T(4), songList: { ...rec, updatedAt: T(4) } }), false)
})
