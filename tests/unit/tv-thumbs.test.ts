import { test } from "node:test"
import assert from "node:assert/strict"
import path from "node:path"
import { parseThumbSecond, thumbPath, thumbsDir } from "../../src/lib/tv/thumbs.ts"

test("preview seconds are whole, non-negative and at most a day", () => {
  assert.equal(parseThumbSecond("0"), 0)
  assert.equal(parseThumbSecond("4512"), 4512)
  assert.equal(parseThumbSecond("86400"), 86400)
  for (const bad of [null, "", "-1", "1.5", "86401", "999999", "12a", "../1"]) assert.equal(parseThumbSecond(bad), null, String(bad))
})

test("previews are cached per file and second inside the data directory", () => {
  const file = thumbPath("0b6f3c1e-1a2b-4c3d-8e9f-001122334455", 90)
  assert.equal(path.dirname(path.dirname(file)), thumbsDir())
  assert.ok(file.endsWith(path.join("0b6f3c1e-1a2b-4c3d-8e9f-001122334455", "90.jpg")))
})
