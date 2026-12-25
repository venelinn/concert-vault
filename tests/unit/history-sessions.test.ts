import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { openDatabase } from "../../src/lib/db/connection.ts"
import { insertConcert } from "../../src/lib/db/concerts.ts"
import { insertSource } from "../../src/lib/db/sources.ts"
import { clearHistory, parseSession, playCounts, storeSessions } from "../../src/lib/history/sessions.ts"

function seed() {
  const db = openDatabase(path.join(mkdtempSync(path.join(tmpdir(), "cv-hs-")), "t.db"))
  const s = insertSource(db, { path: "/x", name: "X" })
  const id = insertConcert(db, { source_id: s, rel_path: "a", kind: "folder", scanned_artist: "Bryan Adams", scanned_date: "1985-07-13", scanned_venue: "Wembley", scanned_city: "London", format: "MKV", media_type: "video", total_bytes: 1, duration_seconds: 5000, quality: null, now: "2026-01-01T00:00:00.000Z" })
  return { db, id }
}

const session = (over: Record<string, unknown> = {}) => ({
  id: "6f1c2b3a-1111-4222-8333-444455556666",
  startedAt: "2026-12-09T20:00:00.000Z",
  endedAt: "2026-12-09T21:00:00.000Z",
  played: 3000,
  furthest: 3100,
  duration: 5000,
  finished: false,
  songs: [{ n: 1, title: "Summer Of '69 (Live)" }, { n: 2, title: "Intro" }, { n: 3, title: "Heaven" }],
  ...over,
})

test("a viewing delivered twice is stored once, with labels and song keys", () => {
  const { db, id } = seed()
  const s = session({ concertId: id })
  assert.deepEqual(storeSessions(db, "tv-living-room", [s], "nas"), { stored: [s.id], invalid: 0 })
  assert.deepEqual(storeSessions(db, "tv-living-room", [s], "nas"), { stored: [s.id], invalid: 0 })
  const rows = db.prepare("SELECT artist, title, concert_date, source FROM watch_session").all()
  assert.equal(rows.length, 1)
  assert.deepEqual({ ...rows[0] }, { artist: "Bryan Adams", title: null, concert_date: "1985-07-13", source: "nas" })
  // "Intro" is not a song.
  const songs = db.prepare("SELECT position, song_key FROM watch_session_song ORDER BY position").all().map((r) => ({ ...r }))
  assert.deepEqual(songs, [{ position: 1, song_key: "summer of 69" }, { position: 3, song_key: "heaven" }])
  assert.deepEqual(playCounts(db).get(id), { playCount: 1, lastPlayedAt: "2026-12-09T21:00:00.000Z" })
})

test("invalid viewings are skipped; unknown concerts are kept without labels", () => {
  const { db } = seed()
  const ok = session({ concertId: "gone-concert" })
  const short = session({ id: "6f1c2b3a-1111-4222-8333-444455556667", concertId: "x", played: 12 })
  const backwards = session({ id: "6f1c2b3a-1111-4222-8333-444455556668", concertId: "x", endedAt: "2026-12-09T19:00:00.000Z" })
  const result = storeSessions(db, "tv-living-room", [ok, short, backwards, null, { id: "nope" }], "paired")
  assert.deepEqual(result, { stored: [ok.id], invalid: 4 })
  assert.equal((db.prepare("SELECT artist FROM watch_session").get() as { artist: string | null }).artist, null)
})

test("parseSession drops bad songs and keeps good ones", () => {
  const s = parseSession(session({ concertId: "c", songs: [{ n: 0, title: "x" }, { n: 2, title: "  " }, { n: 4, title: "Run to You" }, "junk"] }))
  assert.deepEqual(s?.songs, [{ n: 4, title: "Run to You" }])
})

test("clearing history removes viewings and songs", () => {
  const { db, id } = seed()
  storeSessions(db, "tv-living-room", [session({ concertId: id })], "nas")
  assert.equal(clearHistory(db), 1)
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM watch_session_song").get() as { n: number }).n, 0)
})

test("index songs end where the next song starts, else at the file's end (spec 007 GET /index)", async () => {
  const { indexSongs } = await import("../../src/lib/tv/search-index.ts")
  const file = (over: object) => ({ id: "f", url: "", durationSeconds: 600, bytes: null, container: "MKV", videoCodec: null, audioCodec: null, audioChannels: null, title: null, chapters: [], ...over })
  const songs = indexSongs([
    file({ chapters: [{ start: 0, title: "One" }, { start: 200, title: "Two" }] }),
    file({ title: "Three", durationSeconds: 300 }),
    file({}),
  ])
  assert.deepEqual(songs, [
    { f: 0, s: 0, e: 200, t: "One" },
    { f: 0, s: 200, e: 600, t: "Two" },
    { f: 1, s: 0, e: 300, t: "Three" },
  ])
})
