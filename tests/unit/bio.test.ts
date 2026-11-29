import { test } from "node:test"
import assert from "node:assert/strict"
import { bioParagraphs } from "../../src/lib/bio.ts"

test("single newlines, blank lines and CRLF all become paragraphs", () => {
  assert.deepEqual(bioParagraphs("One.\nTwo.\r\n\r\nThree."), ["One.", "Two.", "Three."])
  assert.deepEqual(bioParagraphs(null), [])
})

test("very long paragraphs are split at sentence ends, not inside abbreviations", () => {
  const s = (i: number) => `Sentence number ${i} talks about St. Louis and the U.S. tour in detail for a while.`
  const long = Array.from({ length: 20 }, (_, i) => s(i)).join(" ")
  const paras = bioParagraphs(long, 300)
  assert.ok(paras.length > 3)
  assert.ok(paras.every((p) => p.length <= 300 + s(19).length))
  assert.ok(paras.every((p) => p.endsWith("while.")))
  assert.equal(paras.join(" "), long)
})
