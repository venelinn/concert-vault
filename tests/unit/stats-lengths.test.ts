import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { openDatabase } from "../../src/lib/db/connection.ts"
import { insertConcert } from "../../src/lib/db/concerts.ts"
import { insertSource } from "../../src/lib/db/sources.ts"
import { lengthBuckets } from "../../src/lib/stats/lengths.ts"

test("concert lengths: recordings only, bucketed by minutes, the last bucket open", () => {
  const db = openDatabase(path.join(mkdtempSync(path.join(tmpdir(), "cv-len-")), "t.db"))
  const src = insertSource(db, { path: "/a", name: "A" })
  let n = 0
  const add = (minutes: number) =>
    insertConcert(db, { source_id: src, rel_path: `c${++n}`, kind: "folder", scanned_artist: "A", scanned_date: null, scanned_venue: null, scanned_city: null, format: "MKV", media_type: "video", total_bytes: 1, duration_seconds: minutes * 60, quality: null })
  for (const m of [12, 45, 59, 61, 95, 130, 200]) add(m)
  const film = add(100)
  db.prepare("UPDATE concert SET content_type = 'film' WHERE id = ?").run(film)
  assert.deepEqual(lengthBuckets(db).map((b) => b.count), [1, 2, 1, 1, 1, 1])
})
