import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { openDatabase } from "../../src/lib/db/connection.ts"
import { insertConcert } from "../../src/lib/db/concerts.ts"
import { reportProgress } from "../../src/lib/db/progress.ts"
import { insertSource } from "../../src/lib/db/sources.ts"
import { storeSessions } from "../../src/lib/history/sessions.ts"
import { monthBuckets, watchingStats, weekBuckets, weekStart, yearSummary } from "../../src/lib/history/stats.ts"

function seed() {
  const db = openDatabase(path.join(mkdtempSync(path.join(tmpdir(), "cv-hst-")), "t.db"))
  const s = insertSource(db, { path: "/x", name: "X" })
  const add = (artist: string, date: string) =>
    insertConcert(db, { source_id: s, rel_path: `${artist} ${date}`, kind: "folder", scanned_artist: artist, scanned_date: date, scanned_venue: null, scanned_city: null, format: "MKV", media_type: "video", total_bytes: 1, duration_seconds: 3600, quality: null, now: "2026-01-01T00:00:00.000Z" })
  return { db, a: add("Bryan Adams", "1985-07-13"), b: add("Queen", "1986-07-12"), c: add("Queen", "1981-11-24") }
}

let n = 0
const view = (concertId: string, startedAt: string, played: number, songs: string[] = [], finished = false) => {
  n++
  const start = new Date(startedAt)
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    concertId,
    startedAt: start.toISOString(),
    endedAt: new Date(start.getTime() + played * 1000).toISOString(),
    played,
    furthest: played,
    duration: 3600,
    finished,
    songs: songs.map((title, i) => ({ n: i + 1, title })),
  }
}

test("weeks start on Monday in local time and months are calendar months", () => {
  const now = new Date(2026, 11, 9, 12) // Wednesday 9 Dec 2026
  assert.equal(weekStart(now).getDay(), 1)
  assert.equal(weekStart(now).getDate(), 7)
  const rows = [
    { started_at: new Date(2026, 11, 7, 0, 30).toISOString(), played_seconds: 100 }, // this Monday
    { started_at: new Date(2026, 11, 6, 23, 30).toISOString(), played_seconds: 50 }, // last Sunday
    { started_at: new Date(2025, 0, 1).toISOString(), played_seconds: 999 }, // too old
  ]
  const weeks = weekBuckets(rows, now)
  assert.equal(weeks.length, 12)
  assert.equal(weeks[11].seconds, 100)
  assert.equal(weeks[10].seconds, 50)
  const months = monthBuckets(rows, now)
  assert.equal(months[11].key, "2026-12")
  assert.equal(months[11].seconds, 150)
  assert.equal(months[0].key, "2026-01")
})

test("tops, unfinished, share seen and the year summary", () => {
  const { db, a, b, c } = seed()
  const now = new Date("2026-12-09T12:00:00Z")
  storeSessions(db, "tv-living-room", [
    view(a, "2026-12-01T20:00:00Z", 3000, ["Summer of '69", "Heaven"], true),
    view(a, "2026-12-05T20:00:00Z", 600, ["Summer Of 69 (Live)"]),
    view(b, "2026-11-20T20:00:00Z", 1200, ["Radio Ga Ga"]),
    view(c, "2025-06-01T20:00:00Z", 300),
    view(b, "2027-03-01T20:00:00Z", 300), // TV clock in the future: ignored
  ], "nas")
  reportProgress(db, b, { fileId: null, positionSeconds: 1200, playedSeconds: 1200, durationSeconds: 3600 }, "2026-11-20T20:20:00.000Z")

  const s = watchingStats(db, now)
  assert.equal(s.viewings, 4)
  assert.equal(s.seconds, 5100)
  assert.deepEqual(s.topArtists.map((t) => [t.label, t.viewings]), [["Bryan Adams", 2], ["Queen", 2]]) // tie: more time first
  assert.equal(s.topConcerts[0].concertId, a)
  assert.deepEqual(s.topSongs[0], { ...s.topSongs[0], label: "Summer of '69", detail: "Bryan Adams", viewings: 2 })
  assert.deepEqual(s.unfinished.map((u) => u.concertId), [b])
  assert.equal(s.seen, 3)
  assert.equal(s.catalog, 3)
  assert.deepEqual(s.years, [2026, 2025])

  const y = yearSummary(db, 2026, now)!
  assert.equal(y.viewings, 3)
  assert.equal(y.concerts, 2)
  assert.equal(y.decade?.label, "1980s")
  assert.equal(y.longest?.concertId, a)
  assert.equal(yearSummary(db, 2019, now), null)
})

test("home shelves: recently watched, most played, on this day (spec 007)", async () => {
  const { mostPlayedIds, onThisDayIds, recentlyWatchedIds } = await import("../../src/lib/history/shelves.ts")
  const { db, a, b, c } = seed()
  storeSessions(db, "tv-living-room", [
    view(a, "2026-12-01T20:00:00Z", 300),
    view(a, "2026-12-02T20:00:00Z", 300),
    view(b, "2026-12-03T20:00:00Z", 300),
    view("gone", "2026-12-04T20:00:00Z", 300),
  ], "nas")
  assert.deepEqual(recentlyWatchedIds(db), [b, a])
  assert.deepEqual(mostPlayedIds(db), [a])
  // a: 1985-07-13, b: 1986-07-12, c: 1981-11-24
  assert.deepEqual(onThisDayIds(db, new Date(2026, 6, 13)), [a])
  assert.deepEqual(onThisDayIds(db, new Date(2026, 10, 24)), [c])
  assert.deepEqual(onThisDayIds(db, new Date(2026, 0, 1)), [])
})
