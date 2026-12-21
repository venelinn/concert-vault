import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { openDatabase } from "../../src/lib/db/connection.ts"
import { insertSource } from "../../src/lib/db/sources.ts"
import { insertConcert, replaceMediaFiles } from "../../src/lib/db/concerts.ts"
import { absorbedExtraConcerts, extraName, listExtras, replaceExtras } from "../../src/lib/db/extras.ts"

const concert = (db: ReturnType<typeof openDatabase>, source: string, relPath: string) =>
  insertConcert(db, { source_id: source, rel_path: relPath, kind: "folder", scanned_artist: "Madonna", scanned_date: "2016", scanned_venue: null, scanned_city: null, format: "MKV", media_type: "video", total_bytes: 1, duration_seconds: null, quality: null })
const file = (rel_path: string, duration_seconds: number | null = 60) => ({ rel_path, format: "MKV", bytes: 1, duration_seconds })

test("extras: replaced in place (ids kept), listed in name order, never in the concert's files", () => {
  const db = openDatabase(path.join(mkdtempSync(path.join(tmpdir(), "cv-extras-")), "t.db"))
  const s = insertSource(db, { path: "/x", name: "X" })
  const show = concert(db, s, "Rebel Heart")
  replaceMediaFiles(db, show, [file("Rebel Heart/show.mkv", 7140)])
  replaceExtras(db, show, [file("Rebel Heart/EXTRAS/02. Like A Prayer.mkv"), file("Rebel Heart/EXTRAS/01. Tears.mkv")])
  const first = listExtras(db, show)
  assert.deepEqual(first.map((e) => extraName(e.rel_path)), ["Tears", "Like A Prayer"])
  replaceExtras(db, show, [file("Rebel Heart/EXTRAS/01. Tears.mkv", 90)])
  const again = listExtras(db, show)
  assert.equal(again.length, 1)
  assert.equal(again[0].id, first[0].id)
  assert.equal(again[0].duration_seconds, 90)
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM media_file WHERE concert_id = ?").get(show) as { n: number }).n, 1)
})

test("extras: a missing concert made only of another's extras is found as absorbed", () => {
  const db = openDatabase(path.join(mkdtempSync(path.join(tmpdir(), "cv-extras-")), "t.db"))
  const s = insertSource(db, { path: "/x", name: "X" })
  const show = concert(db, s, "Rebel Heart")
  const old = concert(db, s, "Rebel Heart/EXTRAS")
  const other = concert(db, s, "Elsewhere")
  replaceMediaFiles(db, old, [file("Rebel Heart/EXTRAS/01. Tears.mkv"), file("Rebel Heart/EXTRAS/02. Like A Prayer.mkv")])
  replaceMediaFiles(db, other, [file("Elsewhere/a.mkv")])
  db.prepare("UPDATE concert SET status = 'missing' WHERE id IN (?, ?)").run(old, other)
  assert.deepEqual(absorbedExtraConcerts(db, s), [])
  replaceExtras(db, show, [file("Rebel Heart/EXTRAS/01. Tears.mkv")])
  assert.deepEqual(absorbedExtraConcerts(db, s), [], "only some of its files are extras")
  replaceExtras(db, show, [file("Rebel Heart/EXTRAS/01. Tears.mkv"), file("Rebel Heart/EXTRAS/02. Like A Prayer.mkv")])
  assert.deepEqual(absorbedExtraConcerts(db, s), [{ id: old, ownerId: show }])
})
