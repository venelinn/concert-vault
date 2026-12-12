import assert from "node:assert/strict"
import { test } from "node:test"
import { visibleBox } from "../../src/lib/artwork/process.ts"

/** A w×h alpha channel: opaque inside the box, a faint glow (alpha 10) elsewhere. */
function alpha(w: number, h: number, box: { left: number; top: number; width: number; height: number }): Uint8Array {
  const px = new Uint8Array(w * h).fill(10)
  for (let y = box.top; y < box.top + box.height; y++) for (let x = box.left; x < box.left + box.width; x++) px[y * w + x] = 255
  return px
}

test("a logo centred on a wide transparent canvas is cut to its visible pixels", () => {
  const box = { left: 250, top: 40, width: 300, height: 230 }
  assert.deepEqual(visibleBox(alpha(800, 310, box), 800, 310), box)
})

test("a logo that already fills its canvas keeps every pixel", () => {
  assert.deepEqual(visibleBox(alpha(40, 20, { left: 0, top: 0, width: 40, height: 20 }), 40, 20), { left: 0, top: 0, width: 40, height: 20 })
})

test("a fully transparent image has no box", () => {
  assert.equal(visibleBox(new Uint8Array(40 * 20), 40, 20), null)
})
