import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { openDatabase } from "../../src/lib/db/connection.ts"
import { insertConcert, replaceMediaFiles, setNotes } from "../../src/lib/db/concerts.ts"
import { insertSource } from "../../src/lib/db/sources.ts"
import { loadDetail, loadSummaries, sampleConcertIds } from "../../src/lib/tv/catalog.ts"
import { formatLabel } from "../../src/lib/tv/present.ts"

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
  assert.equal(detail.formatLabel, "MKV · H.264 · DTS 5.1")
  assert.equal(await loadDetail(db, "00000000-0000-0000-0000-000000000000"), null)
})

test("samples cover each container/codec combination once", () => {
  const { db, id } = seed()
  assert.deepEqual(sampleConcertIds(db), [id])
})

test("format label without codecs", () => {
  assert.equal(formatLabel("M2TS", undefined), "M2TS")
  assert.equal(formatLabel("MKV", { id: "x", url: "media/x", durationSeconds: null, container: "MKV", videoCodec: "hevc", audioCodec: null, audioChannels: 2 }), "MKV · HEVC · Stereo")
})
