import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { openDatabase } from "../../src/lib/db/connection.ts"
import { effective, getConcert, setOverrides, type ConcertRow } from "../../src/lib/db/concerts.ts"
import { insertSource } from "../../src/lib/db/sources.ts"
import { stmt } from "../../src/lib/db/statements.ts"
import { startSync } from "../../src/lib/scan/runner.ts"

test("venue can be saved empty on purpose; blank still reverts; artist can't be cleared", async () => {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), "cv-clear-")))
  const db = openDatabase(path.join(root, "data", "test.db"))
  const lib = path.join(root, "lib")
  mkdirSync(path.join(lib, "Radiohead - 1997-06-28 - Glastonbury, Pilton"), { recursive: true })
  writeFileSync(path.join(lib, "Radiohead - 1997-06-28 - Glastonbury, Pilton", "01.flac"), "x")
  insertSource(db, { path: lib, name: "A" })
  const started = startSync(db)
  assert.ok(started.ok)
  await started.done
  const id = (stmt(db, "SELECT id FROM concert").get() as { id: string }).id
  assert.equal(effective(getConcert(db, id)!).venue, "Glastonbury")

  setOverrides(db, id, { venue: "" })
  const cleared = getConcert(db, id) as ConcertRow
  assert.equal(cleared.venue_override, "")
  assert.equal(effective(cleared).venue, null)
  assert.ok(!cleared.search_text?.includes("glastonbury"))

  setOverrides(db, id, { venue: "  " })
  assert.equal(getConcert(db, id)!.venue_override, null)
  assert.equal(effective(getConcert(db, id)!).venue, "Glastonbury")

  setOverrides(db, id, { artist: "" })
  assert.equal(getConcert(db, id)!.artist_override, null)
})
