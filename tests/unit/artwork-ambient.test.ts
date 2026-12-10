import assert from "node:assert/strict"
import { test } from "node:test"
import { artIdOf, isAmbientBackdrop, type AmbientCandidate } from "../../src/lib/artwork/ambient.ts"

const good: AmbientCandidate = { role: "backdrop", origin: "online", width: 1920, height: 1080, fit: "crop" }

test("a Full HD online backdrop qualifies", () => {
  assert.equal(isAmbientBackdrop(good), true)
  assert.equal(isAmbientBackdrop({ ...good, origin: "manual", width: 3840, height: 2160 }), true)
})

test("video frames, posters and small images don't", () => {
  assert.equal(isAmbientBackdrop({ ...good, origin: "video_frame" }), false)
  assert.equal(isAmbientBackdrop({ ...good, role: "poster" }), false)
  assert.equal(isAmbientBackdrop({ ...good, width: 1280, height: 720 }), false)
  assert.equal(isAmbientBackdrop(null), false)
})

test("a cover placed on a blurred copy (fill) doesn't; old rows use the shape", () => {
  assert.equal(isAmbientBackdrop({ ...good, fit: "fill" }), false)
  assert.equal(isAmbientBackdrop({ ...good, fit: null }), true)
  assert.equal(isAmbientBackdrop({ ...good, width: 2000, height: 2000, fit: null }), false)
})

test("artIdOf reads the id from a TV artwork URL", () => {
  const id = "0b7f2c1e-1111-4222-8333-944445555666"
  assert.equal(artIdOf(`art/${id}/sm?v=abc`), id)
  assert.equal(artIdOf("media/x"), null)
  assert.equal(artIdOf(null), null)
})
