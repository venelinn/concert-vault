import { test } from "node:test"
import assert from "node:assert/strict"
import { contentTypeFor, parseRange } from "../../src/lib/tv/range.ts"

test("no or unusable Range header means the whole file", () => {
  assert.deepEqual(parseRange(null, 100), { kind: "full" })
  assert.deepEqual(parseRange("bytes=0-1,5-9", 100), { kind: "full" })
  assert.deepEqual(parseRange("items=0-5", 100), { kind: "full" })
  assert.deepEqual(parseRange("bytes=-", 100), { kind: "full" })
})

test("single ranges", () => {
  assert.deepEqual(parseRange("bytes=0-1023", 5000), { kind: "partial", range: { start: 0, end: 1023 } })
  assert.deepEqual(parseRange("bytes=4000-", 5000), { kind: "partial", range: { start: 4000, end: 4999 } })
  assert.deepEqual(parseRange("bytes=4000-99999", 5000), { kind: "partial", range: { start: 4000, end: 4999 } })
  assert.deepEqual(parseRange("bytes=-500", 5000), { kind: "partial", range: { start: 4500, end: 4999 } })
  assert.deepEqual(parseRange("bytes=-9000", 5000), { kind: "partial", range: { start: 0, end: 4999 } })
})

test("unsatisfiable ranges", () => {
  assert.deepEqual(parseRange("bytes=5000-", 5000), { kind: "unsatisfiable" })
  assert.deepEqual(parseRange("bytes=10-5", 5000), { kind: "unsatisfiable" })
  assert.deepEqual(parseRange("bytes=-0", 5000), { kind: "unsatisfiable" })
  assert.deepEqual(parseRange("bytes=0-", 0), { kind: "unsatisfiable" })
})

test("content types by extension", () => {
  assert.equal(contentTypeFor("Show/01. Intro.MKV"), "video/x-matroska")
  assert.equal(contentTypeFor("BDMV/STREAM/00001.m2ts"), "video/mp2t")
  assert.equal(contentTypeFor("a.m4v"), "video/mp4")
  assert.equal(contentTypeFor("noext"), "application/octet-stream")
})
