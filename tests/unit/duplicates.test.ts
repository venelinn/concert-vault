import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { openDatabase } from "../../src/lib/db/connection.ts"
import { getConcert, insertConcert, setOverrides } from "../../src/lib/db/concerts.ts"
import { insertSource } from "../../src/lib/db/sources.ts"
import { dismissGroup, duplicateGroups, duplicatesOf, openGroupCount, setPreferred, undismissGroup } from "../../src/lib/duplicates/queries.ts"
import { catalogQuery } from "../../src/lib/db/queries.ts"
import { parseCatalogState } from "../../src/lib/search/url-state.ts"

function seed() {
  const db = openDatabase(path.join(mkdtempSync(path.join(tmpdir(), "cv-dup-")), "t.db"))
  const a = insertSource(db, { path: "/a", name: "A" })
  const b = insertSource(db, { path: "/b", name: "B" })
  let n = 0
  const add = (src: string, artist: string | null, date: string | null) =>
    insertConcert(db, { source_id: src, rel_path: `x${++n}`, kind: "folder", scanned_artist: artist, scanned_date: date, scanned_venue: null, scanned_city: null, format: "FLAC", media_type: "audio", total_bytes: 1, duration_seconds: null, quality: null })
  return { db, a, b, add }
}

test("groups across sources, ignoring case, accents and spaces; never unknown artist or partial date", () => {
  const { db, a, b, add } = seed()
  add(a, "Sigur Rós", "2005-11-21")
  add(b, "  sigur ros ", "2005-11-21")
  add(a, "Phish", "1995-12")
  add(b, "Phish", "1995-12")
  add(a, null, "2001-01-01")
  add(b, null, "2001-01-01")
  const groups = duplicateGroups(db)
  assert.equal(groups.length, 1)
  assert.equal(groups[0].members.length, 2)
  assert.deepEqual(new Set(groups[0].members.map((m) => m.sourceName)), new Set(["A", "B"]))
})

test("a correction creates and then breaks a group", () => {
  const { db, a, add } = seed()
  add(a, "Wilco", "2004-06-12")
  const bootleg = add(a, "untitled", null)
  assert.equal(openGroupCount(db), 0)
  setOverrides(db, bootleg, { artist: "Wilco", date: "2004-06-12" })
  assert.equal(openGroupCount(db), 1)
  assert.equal(duplicatesOf(db, bootleg).length, 1)
  setOverrides(db, bootleg, { date: "2004-06-13" })
  assert.equal(openGroupCount(db), 0)
})

test("one preferred copy per group; reset when the group key changes; dups filters", () => {
  const { db, a, b, add } = seed()
  const x = add(a, "Radiohead", "1997-06-28")
  const y = add(b, "Radiohead", "1997-06-28")
  setPreferred(db, x, true)
  setPreferred(db, y, true)
  assert.equal(getConcert(db, x)?.is_preferred, 0)
  assert.equal(getConcert(db, y)?.is_preferred, 1)
  const ids = (p: Record<string, string>) => catalogQuery(db, parseCatalogState({ group: "0", ...p })).items.map((i) => i.id).sort()
  add(a, "Other", "2000-01-01")
  assert.deepEqual(ids({ dups: "only" }), [x, y].sort())
  assert.ok(!ids({ dups: "preferred" }).includes(x))
  setOverrides(db, y, { date: "1997-06-29" })
  assert.equal(getConcert(db, y)?.is_preferred, 0)
})

test("dismissed until the set of copies changes; restore", () => {
  const { db, a, b, add } = seed()
  add(a, "Phish", "1995-12-31")
  add(b, "Phish", "1995-12-31")
  const key = duplicateGroups(db)[0].dupKey
  dismissGroup(db, key)
  assert.equal(openGroupCount(db), 0)
  assert.equal(duplicateGroups(db, { dismissed: true }).length, 1)
  add(b, "phish", "1995-12-31")
  assert.equal(openGroupCount(db), 1) // a new copy brings it back
  dismissGroup(db, key)
  undismissGroup(db, key)
  assert.equal(openGroupCount(db), 1)
  assert.equal(duplicateGroups(db, { sourceId: a }).length, 1)
})

test("Various Artists on one date are copies only of the same show (two episodes aired the same day are not)", () => {
  const { db, a, b, add } = seed()
  const police = add(a, "Various Artists", "2020-11-20")
  const diana = add(a, "Various Artists", "2020-11-20")
  setOverrides(db, police, { venue: "The Story Of The Songs: Police And Sting" })
  setOverrides(db, diana, { venue: "The Story Of The Songs: Diana Ross" })
  assert.equal(duplicateGroups(db).length, 0)
  const copy = add(b, "various artists", "2020-11-20")
  setOverrides(db, copy, { venue: "the story of the songs: police and sting" })
  const groups = duplicateGroups(db)
  assert.equal(groups.length, 1)
  assert.deepEqual(new Set(groups[0].members.map((m) => m.id)), new Set([police, copy]))
})
