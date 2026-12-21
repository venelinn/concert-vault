import assert from "node:assert/strict"
import { test } from "node:test"
import { episodeName, nextEpisode } from "../../src/lib/shows/view.ts"

test("an episode's own name drops the show's name in front; a bare number has none", () => {
  assert.equal(episodeName("The Story Of The Songs", "The Story Of The Songs: Madonna"), "Madonna")
  assert.equal(episodeName("Classic Albums", "Classic Albums: Deep Purple - Machine Head"), "Deep Purple - Machine Head")
  assert.equal(episodeName("Into The Void", "Into The Void – Episode 3"), null)
  assert.equal(episodeName("Into The Void", "Into The Void – Season 2, Episode 1"), null)
  assert.equal(episodeName("Classic Albums", "Judas Priest: British Steel"), "Judas Priest: British Steel")
  assert.equal(episodeName("X", null), null)
})

test("Play starts the episode in progress, else the first unwatched, else the first", () => {
  const e = (watched: boolean, progress: number | null) => ({ watched, progress })
  const a = [e(true, null), e(false, null), e(false, 0.4)]
  assert.equal(nextEpisode(a), a[2])
  const b = [e(true, null), e(false, null), e(false, null)]
  assert.equal(nextEpisode(b), b[1])
  const c = [e(true, null), e(true, null)]
  assert.equal(nextEpisode(c), c[0])
  assert.equal(nextEpisode([]), null)
})
