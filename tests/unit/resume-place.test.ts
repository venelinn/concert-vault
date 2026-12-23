import { test } from "node:test"
import assert from "node:assert/strict"
import { placeResume } from "../../src/lib/tv/playlist.ts"

const two = [{ id: "a", durationSeconds: 1000 }, { id: "b", durationSeconds: 2000 }]

test("a known file resumes where it was", () => {
  assert.deepEqual(placeResume({ fileId: "b", positionSeconds: 50, playedSeconds: 1050 }, two), { fileId: "b", positionSeconds: 50 })
})

test("a file that is gone resumes at the same spot in the concert", () => {
  assert.deepEqual(placeResume({ fileId: null, positionSeconds: 793, playedSeconds: 793 }, [{ id: "x", durationSeconds: 1768 }]), { fileId: "x", positionSeconds: 793 })
  assert.deepEqual(placeResume({ fileId: "old", positionSeconds: 300, playedSeconds: 1300 }, two), { fileId: "b", positionSeconds: 300 })
})

test("nothing to resume stays nothing", () => {
  assert.equal(placeResume(null, two), null)
  assert.equal(placeResume({ fileId: null, positionSeconds: 5, playedSeconds: 5 }, []), null)
})
