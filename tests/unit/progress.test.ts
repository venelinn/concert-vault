import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { openDatabase } from "../../src/lib/db/connection.ts"
import { insertConcert, replaceMediaFiles } from "../../src/lib/db/concerts.ts"
import { insertSource } from "../../src/lib/db/sources.ts"
import { clearProgress, continueWatchingIds, getProgress, markWatched, reportProgress, resumeFor } from "../../src/lib/db/progress.ts"

function seed() {
  const db = openDatabase(path.join(mkdtempSync(path.join(tmpdir(), "cv-pr-")), "t.db"))
  const s = insertSource(db, { path: "/x", name: "X" })
  const add = (artist: string) => {
    const id = insertConcert(db, { source_id: s, rel_path: artist, kind: "folder", scanned_artist: artist, scanned_date: "2024", scanned_venue: null, scanned_city: null, format: "MKV", media_type: "video", total_bytes: 1, duration_seconds: 1000, quality: null, now: "2026-01-01T00:00:00.000Z" })
    replaceMediaFiles(db, id, [{ rel_path: `${artist}/a.mkv`, format: "MKV", bytes: 1, duration_seconds: 1000 }] as never)
    const file = (db.prepare("SELECT id FROM media_file WHERE concert_id = ?").get(id) as { id: string }).id
    return { id, file }
  }
  return { db, a: add("A"), b: add("B") }
}

const at = (minute: number) => `2026-02-01T00:${String(minute).padStart(2, "0")}:00.000Z`

test("progress is resumable between 30 s and 90%, and listed newest first", () => {
  const { db, a, b } = seed()
  reportProgress(db, a.id, { fileId: a.file, positionSeconds: 10, playedSeconds: 10, durationSeconds: 1000 }, at(1))
  assert.deepEqual(continueWatchingIds(db), []) // under 30 s
  assert.equal(resumeFor(db, a.id), null)
  reportProgress(db, a.id, { fileId: a.file, positionSeconds: 300, playedSeconds: 300, durationSeconds: 1000 }, at(2))
  reportProgress(db, b.id, { fileId: b.file, positionSeconds: 120, playedSeconds: 120, durationSeconds: 1000 }, at(3))
  assert.deepEqual(continueWatchingIds(db), [b.id, a.id])
  assert.deepEqual(resumeFor(db, a.id), { fileId: a.file, positionSeconds: 300, playedSeconds: 300 })
})

test("a rescan keeps a file's id, so the resume point survives", () => {
  const { db, a } = seed()
  reportProgress(db, a.id, { fileId: a.file, positionSeconds: 300, playedSeconds: 300, durationSeconds: 1000 }, at(1))
  replaceMediaFiles(db, a.id, [
    { rel_path: "A/a.mkv", format: "MKV", bytes: 2, duration_seconds: 1000 },
    { rel_path: "A/b.mkv", format: "MKV", bytes: 1, duration_seconds: 500 },
  ] as never)
  assert.equal((db.prepare("SELECT bytes FROM media_file WHERE id = ?").get(a.file) as { bytes: number }).bytes, 2)
  assert.equal(resumeFor(db, a.id)?.fileId, a.file)
  replaceMediaFiles(db, a.id, [{ rel_path: "A/b.mkv", format: "MKV", bytes: 1, duration_seconds: 500 }] as never)
  assert.equal(resumeFor(db, a.id)?.fileId, null)
})

test("reaching 90% marks watched and leaves Continue watching; playing again starts a new viewing", () => {
  const { db, a } = seed()
  assert.deepEqual(reportProgress(db, a.id, { fileId: a.file, positionSeconds: 899, playedSeconds: 899, durationSeconds: 1000 }, at(1)), { watched: false })
  assert.deepEqual(reportProgress(db, a.id, { fileId: a.file, positionSeconds: 900, playedSeconds: 900, durationSeconds: 1000 }, at(2)), { watched: true })
  assert.equal(getProgress(db, a.id)?.watched_at, at(2))
  assert.deepEqual(continueWatchingIds(db), [])
  assert.deepEqual(reportProgress(db, a.id, { fileId: a.file, positionSeconds: 950, playedSeconds: 950, durationSeconds: 1000 }, at(3)), { watched: true })
  assert.equal(getProgress(db, a.id)?.watched_at, at(2)) // first time it was finished
  // Played again from the start: in progress again, back in Continue watching.
  assert.deepEqual(reportProgress(db, a.id, { fileId: a.file, positionSeconds: 60, playedSeconds: 60, durationSeconds: 1000 }, at(4)), { watched: false })
  assert.equal(getProgress(db, a.id)?.watched_at, null)
  assert.deepEqual(continueWatchingIds(db), [a.id])
  clearProgress(db, a.id)
  assert.equal(getProgress(db, a.id), undefined)
})

test("mark watched without playing; bad reports are refused", () => {
  const { db, a, b } = seed()
  assert.equal(markWatched(db, a.id, at(1)), true)
  assert.equal(getProgress(db, a.id)?.watched, 1)
  assert.equal(markWatched(db, "00000000-0000-4000-8000-000000000000"), false)
  assert.equal(reportProgress(db, a.id, { fileId: b.file, positionSeconds: 1, playedSeconds: 1, durationSeconds: 1 }), null) // another concert's file
  assert.equal(reportProgress(db, a.id, { fileId: a.file, positionSeconds: -1, playedSeconds: 1, durationSeconds: 1 }), null)
  assert.equal(reportProgress(db, a.id, { fileId: a.file, positionSeconds: Number.NaN, playedSeconds: 1, durationSeconds: 1 }), null)
})

test("deleting a concert drops its progress; removing a file keeps the spot without the file", () => {
  const { db, a, b } = seed()
  reportProgress(db, a.id, { fileId: a.file, positionSeconds: 300, playedSeconds: 300, durationSeconds: 1000 })
  reportProgress(db, b.id, { fileId: b.file, positionSeconds: 300, playedSeconds: 300, durationSeconds: 1000 })
  db.prepare("DELETE FROM concert WHERE id = ?").run(a.id)
  db.prepare("DELETE FROM media_file WHERE id = ?").run(b.file)
  assert.equal(getProgress(db, a.id), undefined)
  assert.equal(getProgress(db, b.id)?.media_file_id, null)
  // The TV places the spot in whatever files the concert has now (placeResume).
  assert.deepEqual(resumeFor(db, b.id), { fileId: null, positionSeconds: 300, playedSeconds: 300 })
  assert.deepEqual(continueWatchingIds(db), [b.id])
})
