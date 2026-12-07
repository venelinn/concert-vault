import assert from "node:assert/strict"
import { test } from "node:test"
import { findBars } from "../../src/lib/artwork/process.ts"

/** A w×h greyscale picture: mid-grey content, black bars of the given rows/columns. */
function picture(w: number, h: number, bars: { top?: number; bottom?: number; left?: number; right?: number }): Uint8Array {
  const px = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const bar = y < (bars.top ?? 0) || y >= h - (bars.bottom ?? 0) || x < (bars.left ?? 0) || x >= w - (bars.right ?? 0)
      px[y * w + x] = bar ? 8 : 90 + ((x * 7 + y * 3) % 60)
    }
  }
  return px
}

test("letterbox bars (a 2.39:1 film in 16:9) are found top and bottom", () => {
  const bars = findBars(picture(320, 180, { top: 22, bottom: 22 }), 320, 180)
  assert.ok(bars)
  assert.equal(Math.round(bars.top * 180), 22)
  assert.equal(Math.round(bars.bottom * 180), 22)
  assert.equal(bars.left, 0)
})

test("pillarbox bars (4:3 in 16:9) are found left and right", () => {
  const bars = findBars(picture(320, 180, { left: 40, right: 40 }), 320, 180)
  assert.ok(bars)
  assert.equal(Math.round(bars.left * 320), 40)
  assert.equal(bars.top, 0)
})

test("a full picture, or one dark edge only (a dark stage), is left alone", () => {
  assert.equal(findBars(picture(320, 180, {}), 320, 180), null)
  assert.equal(findBars(picture(320, 180, { top: 40 }), 320, 180), null)
  // Uneven "bars": a dark ceiling with a thin black line at the bottom isn't a letterbox.
  assert.equal(findBars(picture(320, 180, { top: 40, bottom: 6 }), 320, 180), null)
})

test("a few bright pixels in a bar (compression noise, a logo) don't stop it counting as bar", () => {
  const px = picture(320, 180, { top: 22, bottom: 22 })
  px[5 * 320 + 100] = 200
  px[170 * 320 + 3] = 200
  assert.ok(findBars(px, 320, 180))
})
