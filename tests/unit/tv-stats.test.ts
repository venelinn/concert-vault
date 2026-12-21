import assert from "node:assert/strict"
import { test } from "node:test"
import { summarize, type StatsSession } from "../../src/lib/history/tv-stats.ts"

// Local times, so weekday and hour don't depend on the machine's time zone.
const at = (y: number, m: number, d: number, h: number) => new Date(y, m - 1, d, h).toISOString()
const s = (startedAt: string, seconds: number, artistKey: string | null, concertId: string, film = false): StatsSession => ({ concertId, startedAt, seconds, film, artistKey, artist: artistKey?.toUpperCase() ?? null })

test("totals, split, busiest day and hours, top bands", () => {
  const stats = summarize(
    [
      s(at(2026, 12, 19, 20), 3600, "u2", "a"), // Saturday 20h
      s(at(2026, 12, 19, 21), 1800, "u2", "b"),
      s(at(2026, 12, 15, 9), 600, "acdc", "c", true), // Tuesday 9h, a documentary
    ],
    12,
    7,
  )
  assert.equal(stats.seconds, 6000)
  assert.equal(stats.filmSeconds, 600)
  assert.equal(stats.concertSeconds, 5400)
  assert.equal(stats.busiestDay, 5)
  assert.deepEqual(stats.busiestHours, [18, 22])
  assert.equal(stats.averageSeconds, 2000)
  assert.equal(stats.heat[5][20], 3600)
  assert.deepEqual(stats.top.map((t) => [t.artistKey, t.share]), [["u2", 90], ["acdc", 10]])
  assert.deepEqual(stats.top[0].concertIds, ["a", "b"])
  assert.equal(stats.songs, 12)
})

test("nothing watched", () => {
  const stats = summarize([], 0, 30)
  assert.equal(stats.busiestDay, null)
  assert.equal(stats.busiestHours, null)
  assert.equal(stats.top.length, 0)
})
