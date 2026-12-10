import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { openDatabase } from "../../src/lib/db/connection.ts"
import { insertConcert, replaceMediaFiles, listMediaFiles } from "../../src/lib/db/concerts.ts"
import { getProgress, clearProgress } from "../../src/lib/db/progress.ts"
import { insertSource } from "../../src/lib/db/sources.ts"
import { addToList, isInList, removeFromList } from "../../src/lib/db/watchlist.ts"
import { mergeViewing, type ViewingChange } from "../../src/lib/tvsync/merge.ts"

const TV1 = "tv-one-0001"
const TV2 = "tv-two-0002"

function seed(count = 3) {
  const db = openDatabase(path.join(mkdtempSync(path.join(tmpdir(), "cv-merge-")), "t.db"))
  const sourceId = insertSource(db, { path: "/Volumes/disk/Music", name: "Music" })
  const ids = Array.from({ length: count }, (_, i) => {
    const id = insertConcert(db, { source_id: sourceId, rel_path: `Band ${i}/Live`, kind: "folder", scanned_artist: `Band ${i}`, scanned_date: "2020", scanned_venue: null, scanned_city: null, format: "MKV", media_type: "video", total_bytes: 1, duration_seconds: 3600, quality: null, now: "2026-01-01T00:00:00.000Z" })
    replaceMediaFiles(db, id, [{ rel_path: `Band ${i}/Live/show.mkv`, format: "MKV", bytes: 1, duration_seconds: 3600, quality: null as never }])
    return id
  })
  const folder = mkdtempSync(path.join(tmpdir(), "cv-sync-"))
  mkdirSync(path.join(folder, "viewing"))
  return { db, ids, folder }
}

const t = (minute: number) => `2026-12-01T10:${String(minute).padStart(2, "0")}:00.000Z`

function writeTv(folder: string, deviceId: string, changes: ViewingChange[], name = "Living room") {
  writeFileSync(path.join(folder, "viewing", `${deviceId}.json`), JSON.stringify({ format: 1, deviceId, name, changes }))
}

test("TV changes reach the catalog: My list, progress, watched, start over", async () => {
  const { db, ids, folder } = seed()
  const fileId = listMediaFiles(db, ids[1])[0].id
  writeTv(folder, TV1, [
    { concertId: ids[0], kind: "list", inList: true, at: t(1) },
    { concertId: ids[1], kind: "progress", fileId, position: 600, played: 610, duration: 3600, at: t(2) },
    { concertId: ids[2], kind: "progress", fileId: null, position: 3500, played: 3400, duration: 3600, watched: true, at: t(3) },
  ])
  const r = await mergeViewing(db, folder)
  assert.equal(r.applied, 3)
  assert.ok(isInList(db, ids[0]))
  assert.equal(getProgress(db, ids[1])?.position_seconds, 600)
  assert.equal(getProgress(db, ids[1])?.media_file_id, fileId)
  assert.equal(getProgress(db, ids[2])?.watched, 1)
  assert.deepEqual(r.merged, { [TV1]: t(3) })

  writeTv(folder, TV1, [{ concertId: ids[1], kind: "clear", at: t(4) }])
  await mergeViewing(db, folder)
  assert.equal(getProgress(db, ids[1]), undefined)
})

test("newest wins: an older TV change can't undo a newer removal on the Mac, a newer one can", async () => {
  const { db, ids, folder } = seed()
  addToList(db, ids[0], t(1))
  removeFromList(db, ids[0], t(5))
  writeTv(folder, TV1, [{ concertId: ids[0], kind: "list", inList: true, at: t(3) }])
  await mergeViewing(db, folder)
  assert.equal(isInList(db, ids[0]), false)

  writeTv(folder, TV1, [{ concertId: ids[0], kind: "list", inList: true, at: t(7) }])
  await mergeViewing(db, folder)
  assert.equal(isInList(db, ids[0]), true)
})

test("a cleared progress on the Mac beats an older TV report", async () => {
  const { db, ids, folder } = seed()
  clearProgress(db, ids[0], t(9))
  writeTv(folder, TV1, [{ concertId: ids[0], kind: "progress", position: 100, played: 100, duration: 3600, at: t(8) }])
  await mergeViewing(db, folder)
  assert.equal(getProgress(db, ids[0]), undefined)
})

test("the watermark makes a second merge a no-op; two TVs are merged separately", async () => {
  const { db, ids, folder } = seed()
  writeTv(folder, TV1, [{ concertId: ids[0], kind: "list", inList: true, at: t(1) }])
  writeTv(folder, TV2, [{ concertId: ids[1], kind: "list", inList: true, at: t(2) }], "Bedroom")
  const first = await mergeViewing(db, folder)
  assert.equal(first.applied, 2)
  removeFromList(db, ids[0], t(4))
  const second = await mergeViewing(db, folder)
  assert.equal(second.applied + second.skipped, 0)
  assert.equal(isInList(db, ids[0]), false, "the merged TV change is not re-applied")
  assert.deepEqual(second.merged, { [TV1]: t(1), [TV2]: t(2) })
})

test("malformed files and unknown concerts are skipped, never fatal", async () => {
  const { db, ids, folder } = seed()
  writeFileSync(path.join(folder, "viewing", "broken-device-1.json"), "{ not json")
  writeFileSync(path.join(folder, "viewing", "mismatch-device-2.json"), JSON.stringify({ format: 1, deviceId: "someone-else", changes: [] }))
  writeTv(folder, TV1, [
    { concertId: "00000000-0000-0000-0000-000000000000", kind: "list", inList: true, at: t(1) },
    { concertId: ids[0], kind: "list", inList: true, at: t(2) },
  ])
  const r = await mergeViewing(db, folder)
  assert.deepEqual(r.badFiles.sort(), ["broken-device-1.json", "mismatch-device-2.json"])
  assert.equal(r.applied, 1)
  assert.equal(r.skipped, 1)
})

test("20 mixed changes from two TVs and the Mac: the newest of each wins, nothing is lost (SC-006)", async () => {
  const { db, ids, folder } = seed(5)
  const tv1: ViewingChange[] = []
  const tv2: ViewingChange[] = []
  // Interleaved list toggles per concert; the last one by time decides.
  for (let i = 0; i < 10; i++) {
    const concert = ids[i % 5]
    ;(i % 2 === 0 ? tv1 : tv2).push({ concertId: concert, kind: "list", inList: i % 3 !== 0, at: t(10 + i) })
  }
  for (let i = 0; i < 10; i++) {
    const concert = ids[i % 5]
    ;(i % 2 === 0 ? tv2 : tv1).push({ concertId: concert, kind: "progress", position: i * 60, played: i * 60, duration: 3600, at: t(30 + i) })
  }
  writeTv(folder, TV1, tv1)
  writeTv(folder, TV2, tv2)
  await mergeViewing(db, folder)
  const all = [...tv1, ...tv2]
  for (const id of ids) {
    const lastList = all.filter((c) => c.concertId === id && c.kind === "list").sort((a, b) => a.at.localeCompare(b.at)).at(-1)
    const lastProgress = all.filter((c) => c.concertId === id && c.kind === "progress").sort((a, b) => a.at.localeCompare(b.at)).at(-1)
    if (lastList) assert.equal(isInList(db, id), lastList.inList, `list for ${id}`)
    if (lastProgress) assert.equal(getProgress(db, id)?.position_seconds, lastProgress.position, `progress for ${id}`)
  }
})

test("viewings in the viewing file are stored once, and the watermark still advances (spec 007)", async () => {
  const { db, ids, folder } = seed()
  const session = {
    id: "0b6f3c1e-2a4d-4b5c-8d9e-0f1a2b3c4d5e",
    concertId: ids[0],
    startedAt: t(1),
    endedAt: t(9),
    played: 470,
    furthest: 480,
    duration: 3600,
    finished: false,
    songs: [{ n: 1, title: "Opening Song" }],
  }
  const change: ViewingChange = { concertId: ids[0], kind: "session", at: t(9), session }
  writeTv(folder, TV1, [{ concertId: ids[0], kind: "progress", fileId: null, position: 480, played: 470, duration: 3600, at: t(8) }, change])
  const r = await mergeViewing(db, folder)
  assert.equal(r.sessions, 1)
  assert.equal(r.applied, 1)
  assert.deepEqual(r.merged, { [TV1]: t(9) })

  // The TV re-sends it with a newer change before it saw the watermark: still one viewing.
  writeTv(folder, TV1, [change, { ...change, at: t(10) }])
  const again = await mergeViewing(db, folder)
  assert.equal(again.sessions, 0)
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM watch_session").get() as { n: number }).n, 1)
  assert.equal((db.prepare("SELECT device_id FROM watch_session").get() as { device_id: string }).device_id, TV1)
})
