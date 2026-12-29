import { test } from "node:test"
import assert from "node:assert/strict"
import { compareCopies, showPart, type CopyFacts } from "../../src/lib/duplicates/compare.ts"
import type { ConcertQuality } from "../../src/lib/scan/quality.ts"

const q = (resolution: ConcertQuality["resolution"], channels: ConcertQuality["channels"] = "Stereo") =>
  ({ resolution, channels, hdr: null, atmos: false, dtsx: false, lossless: false, hiRes: false, bitDepth: null, sampleRate: null }) as ConcertQuality
const copy = (id: string, quality: ConcertQuality, gb: number, minutes: number, status: CopyFacts["status"] = "present"): CopyFacts => ({ id, quality, totalBytes: gb * 1e9, durationSeconds: minutes * 60, status })

test("a short partial copy loses to the full one (Dream Theater: 45 min vs 1 h 35 min)", () => {
  const r = compareCopies([copy("m4v", q("SD"), 0.5, 45), copy("folder", q("SD"), 0.9, 95)])
  assert.deepEqual([...r.better.get("folder")!], ["length", "size"])
  assert.equal(r.better.get("m4v")!.size, 0)
  assert.equal(r.suggested, "folder")
})

test("picture decides before size; equal copies suggest nothing", () => {
  const r = compareCopies([copy("big-sd", q("SD"), 4, 120), copy("hd", q("Full HD"), 2, 120)])
  assert.equal(r.suggested, "hd")
  const same = compareCopies([copy("a", q("HD"), 1.6, 130), copy("b", q("HD"), 1.62, 131)])
  assert.equal(same.suggested, null)
  assert.ok([...same.better.values()].every((s) => s.size === 0))
})

test("a copy whose files are missing is never suggested", () => {
  const r = compareCopies([copy("gone", q("4K"), 9, 120, "missing"), copy("here", q("SD"), 1, 120)])
  assert.equal(r.suggested, "here")
})

test("a bonus disc is kept apart from the show (Dream Theater: the folder's 49 min bonus doesn't make it longer)", () => {
  const folder = showPart("Dream Theater/Dark Side Of The Moon", [
    { relPath: "Dream Theater/Dark Side Of The Moon/Dream Theater - Dark Side Of The Moon (Bonus).mkv", bytes: 536e6, durationSeconds: 49 * 60 },
    { relPath: "Dream Theater/Dark Side Of The Moon/Dream Theater - Dark Side Of The Moon.mkv", bytes: 406e6, durationSeconds: 45 * 60 },
  ])
  assert.deepEqual(folder, { seconds: 45 * 60, bytes: 406e6, extras: { count: 1, seconds: 49 * 60, bytes: 536e6 } })
  // The words above the concert's own folder don't count ("Bonus Concerts/…" is not bonus material).
  const single = showPart("Bonus Concerts/Show", [{ relPath: "Bonus Concerts/Show/show.mkv", bytes: 1, durationSeconds: 60 }])
  assert.equal(single.extras.count, 0)
  // Only bonus files: they are the show.
  assert.equal(showPart("x", [{ relPath: "x/Bonus.mkv", bytes: 5, durationSeconds: 60 }]).bytes, 5)
})
