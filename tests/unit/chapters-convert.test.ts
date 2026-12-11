import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { adoptConvertedFile } from "../../src/lib/chapters/refresh.ts"
import { openDatabase } from "../../src/lib/db/connection.ts"
import { insertConcert, replaceMediaFiles } from "../../src/lib/db/concerts.ts"
import { getProgress, reportProgress } from "../../src/lib/db/progress.ts"
import { insertSource } from "../../src/lib/db/sources.ts"

function seed(kind: "folder" | "file") {
  const root = mkdtempSync(path.join(tmpdir(), "cv-conv-"))
  const db = openDatabase(path.join(root, "t.db"))
  const s = insertSource(db, { path: root, name: "X" })
  const video = kind === "folder" ? "Show/Show.mp4" : "Show.mp4"
  const id = insertConcert(db, { source_id: s, rel_path: kind === "folder" ? "Show" : video, kind, scanned_artist: "A", scanned_date: "2017", scanned_venue: null, scanned_city: null, format: "MP4", media_type: "video", total_bytes: 1, duration_seconds: 3000, quality: null, now: "2026-01-01T00:00:00.000Z" })
  replaceMediaFiles(db, id, [{ rel_path: video, format: "MP4", bytes: 1, duration_seconds: 3000 }] as never)
  const file = (db.prepare("SELECT id FROM media_file WHERE concert_id = ?").get(id) as { id: string }).id
  return { db, root, id, file, video }
}

test("a converted video keeps its media_file row, so playback progress stays attached", async () => {
  const { db, root, id, file, video } = seed("folder")
  reportProgress(db, id, { fileId: file, positionSeconds: 600, playedSeconds: 600, durationSeconds: 3000 }, "2026-02-01T00:00:00.000Z")
  const mkv = video.replace(/\.mp4$/, ".mkv")
  writeFileSync(path.join(root, "Show.mkv"), "12345")
  assert.equal(await adoptConvertedFile(db, id, video, mkv, path.join(root, "Show.mkv")), true)
  const row = db.prepare("SELECT id, rel_path, format, bytes FROM media_file WHERE concert_id = ?").get(id)
  assert.deepEqual({ ...(row as object) }, { id: file, rel_path: mkv, format: "MKV", bytes: 5 })
  assert.equal(getProgress(db, id)?.media_file_id, file)
  assert.deepEqual({ ...(db.prepare("SELECT rel_path, format, total_bytes FROM concert WHERE id = ?").get(id) as object) }, { rel_path: "Show", format: "MKV", total_bytes: 5 })
})

test("a concert that is one loose file is renamed with it", async () => {
  const { db, root, id, video } = seed("file")
  writeFileSync(path.join(root, "Show.mkv"), "x")
  assert.equal(await adoptConvertedFile(db, id, video, "Show.mkv", path.join(root, "Show.mkv")), true)
  assert.equal((db.prepare("SELECT rel_path FROM concert WHERE id = ?").get(id) as { rel_path: string }).rel_path, "Show.mkv")
})

test("nothing changes when the MKV isn't there or the row doesn't match", async () => {
  const { db, root, id, video } = seed("folder")
  assert.equal(await adoptConvertedFile(db, id, video, "Show/Show.mkv", path.join(root, "missing.mkv")), false)
  writeFileSync(path.join(root, "Show.mkv"), "x")
  assert.equal(await adoptConvertedFile(db, id, "Show/Other.mp4", "Show/Show.mkv", path.join(root, "Show.mkv")), false)
  assert.equal((db.prepare("SELECT rel_path FROM media_file WHERE concert_id = ?").get(id) as { rel_path: string }).rel_path, video)
})
