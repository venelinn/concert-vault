import assert from "node:assert/strict"
import { test } from "node:test"
import { RAIL_SIZE, railsOf } from "../../src/lib/tv/browse.ts"

const c = (id: string, artist: string | null, artistKey: string | null) => ({ id, artist, artistKey })

test("grouped: one rail per band, in order of each band's first concert", () => {
  const rails = railsOf([c("1", "Rush", "rush"), c("2", "Yes", "yes"), c("3", "Rush", "rush"), c("4", null, null)], true)
  assert.deepEqual(
    rails.map((r) => [r.title, r.ids]),
    [
      ["Rush", ["1", "3"]],
      ["Yes", ["2"]],
      ["", ["4"]],
    ],
  )
  assert.equal(new Set(rails.map((r) => r.id)).size, rails.length)
})

test("ungrouped: untitled rows of RAIL_SIZE, order kept", () => {
  const items = Array.from({ length: RAIL_SIZE * 2 + 1 }, (_, i) => c(String(i), "A", "a"))
  const rails = railsOf(items, false)
  assert.deepEqual(rails.map((r) => r.ids.length), [RAIL_SIZE, RAIL_SIZE, 1])
  assert.equal(rails[1].ids[0], String(RAIL_SIZE))
  assert.ok(rails.every((r) => r.title === ""))
})
