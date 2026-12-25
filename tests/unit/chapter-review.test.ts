import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { clearReason, clearReview, flagForReview, flagReasons, isFlaggedForReview, reviewCount, reviewQueue } from "../../src/lib/db/chapter-review.ts"
import { openDatabase } from "../../src/lib/db/connection.ts"
import { insertConcert } from "../../src/lib/db/concerts.ts"
import { insertSource } from "../../src/lib/db/sources.ts"
import { mergeViewing, type ViewingChange } from "../../src/lib/tvsync/merge.ts"

const TV = "tv-one-0001"
const t = (minute: number) => `2026-12-01T10:${String(minute).padStart(2, "0")}:00.000Z`

function seed() {
  const db = openDatabase(path.join(mkdtempSync(path.join(tmpdir(), "cv-review-")), "t.db"))
  const sourceId = insertSource(db, { path: "/Volumes/disk/Music", name: "Music" })
  const ids = [0, 1].map((i) =>
    insertConcert(db, { source_id: sourceId, rel_path: `Band ${i}/Live`, kind: "folder", scanned_artist: `Band ${i}`, scanned_date: "2020", scanned_venue: null, scanned_city: null, format: "MKV", media_type: "video", total_bytes: 1, duration_seconds: 3600, quality: null, now: "2026-01-01T00:00:00.000Z" }),
  )
  const folder = mkdtempSync(path.join(tmpdir(), "cv-sync-"))
  mkdirSync(path.join(folder, "viewing"))
  return { db, ids, folder }
}

const writeTv = (folder: string, changes: ViewingChange[]) =>
  writeFileSync(path.join(folder, "viewing", `${TV}.json`), JSON.stringify({ format: 1, deviceId: TV, name: "Living room", changes }))

test("a flag keeps where playback was; clearing it holds against older flags", () => {
  const { db, ids } = seed()
  assert.ok(flagForReview(db, ids[0], { positionSeconds: 2530, song: "  Run to You ", device: "Living room" }, t(1)))
  assert.equal(flagForReview(db, "00000000-0000-0000-0000-000000000000", {}, t(1)), false)
  assert.equal(reviewCount(db), 1)
  const [item] = reviewQueue(db)
  assert.deepEqual([item.id, item.positionSeconds, item.song, item.device, item.artist], [ids[0], 2530, "Run to You", "Living room", "Band 0"])

  // A newer flag moves the spot; an older one doesn't.
  flagForReview(db, ids[0], { positionSeconds: 100 }, t(3))
  flagForReview(db, ids[0], { positionSeconds: 50 }, t(2))
  assert.equal(reviewQueue(db)[0].positionSeconds, 100)

  clearReview(db, ids[0], t(4))
  assert.equal(isFlaggedForReview(db, ids[0]), false)
  flagForReview(db, ids[0], {}, t(4))
  assert.equal(isFlaggedForReview(db, ids[0]), false, "not newer than the fix")
  flagForReview(db, ids[0], {}, t(5))
  assert.ok(isFlaggedForReview(db, ids[0]))
})

test("flags from a TV arrive through the NAS, newest wins", async () => {
  const { db, ids, folder } = seed()
  clearReview(db, ids[1], t(5)) // fixed on the Mac after the TV flagged it
  writeTv(folder, [
    { concertId: ids[0], kind: "review", review: true, position: 1200.5, song: "Summer of '69", at: t(1) },
    { concertId: ids[1], kind: "review", review: true, at: t(2) },
  ])
  const r = await mergeViewing(db, folder)
  assert.equal(r.applied, 1)
  assert.deepEqual(
    reviewQueue(db).map((i) => [i.id, i.positionSeconds, i.song, i.device]),
    [[ids[0], 1200.5, "Summer of '69", "Living room"]],
  )

  // Unflagged on the TV later.
  writeTv(folder, [{ concertId: ids[0], kind: "review", review: false, at: t(6) }])
  await mergeViewing(db, folder)
  assert.equal(reviewCount(db), 0)
})

test("a flag gathers reasons; saving chapters takes only the chapters reason off", () => {
  const { db, ids } = seed()
  flagForReview(db, ids[0], { reason: "sound", detail: "DTS 5.1 · 96 kHz · passed through" }, t(1))
  flagForReview(db, ids[0], {}, t(2)) // an older TV: no reason = chapters
  assert.deepEqual(flagReasons(db, ids[0]), ["chapters", "sound"])
  assert.equal(reviewQueue(db)[0].detail, "DTS 5.1 · 96 kHz · passed through", "a flag without details keeps the earlier ones")
  clearReason(db, ids[0], "chapters", t(3))
  assert.deepEqual(flagReasons(db, ids[0]), ["sound"])
  clearReason(db, ids[0], "sound", t(4))
  assert.equal(isFlaggedForReview(db, ids[0]), false)
  assert.deepEqual(flagReasons(db, ids[1]), [])
})

test("a reason from a TV arrives through the NAS, and can be taken off there", async () => {
  const { db, ids, folder } = seed()
  flagForReview(db, ids[0], {}, t(3)) // chapters, flagged on another TV later
  writeTv(folder, [
    { concertId: ids[0], kind: "review", review: true, reason: "playback", detail: "stuck at 0:00", at: t(1) },
  ])
  await mergeViewing(db, folder)
  assert.deepEqual(flagReasons(db, ids[0]), ["chapters", "playback"], "an older change still adds its reason")
  writeTv(folder, [{ concertId: ids[0], kind: "review", review: false, reason: "playback", at: t(6) }])
  await mergeViewing(db, folder)
  assert.deepEqual(flagReasons(db, ids[0]), ["chapters"])
})
