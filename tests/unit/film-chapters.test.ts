import { test } from "node:test"
import assert from "node:assert/strict"
import { allChapters, namedChapters } from "../../src/lib/setlist.ts"

const file = (chapters: { start: number; end: number | null; title: string | null }[]) => ({ chapters: JSON.stringify(chapters) })

test("a documentary keeps placeholder chapters, unnamed (spec 014)", () => {
  const f = file([
    { start: 0, end: 600, title: "Chapter 1" },
    { start: 600, end: 900, title: "00:10:00.000" },
    { start: 900, end: null, title: "Billie Jean" },
  ])
  assert.equal(namedChapters(f), null)
  assert.deepEqual(allChapters(f)?.map((c) => c.title), ["", "", "Billie Jean"])
})

test("one chapter is no chapters", () => {
  assert.equal(allChapters(file([{ start: 0, end: null, title: null }])), null)
})
