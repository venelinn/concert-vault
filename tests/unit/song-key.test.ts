import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { isSong, songKey } from "../../src/lib/history/song-key.ts"

// The same vectors are asserted by the TV app's SongKeyTest (spec 007 contracts/song-key.md).
const vectors = JSON.parse(readFileSync(new URL("../fixtures/song-keys.json", import.meta.url), "utf8")) as { in: string; out: string | null }[]

test("song keys match the shared vectors", () => {
  for (const v of vectors) assert.equal(songKey(v.in), v.out, JSON.stringify(v.in))
})

test("null and undefined are not songs", () => {
  assert.equal(songKey(null), null)
  assert.equal(songKey(undefined), null)
  assert.equal(isSong("Heaven"), true)
  assert.equal(isSong("Intro"), false)
})
