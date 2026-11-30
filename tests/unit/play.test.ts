import { test } from "node:test"
import assert from "node:assert/strict"
import { absoluteTargets, playTargets } from "../../src/lib/play/vlc.ts"

test("a Blu-ray folder opens as a disc; other files play in natural order", () => {
  const bd = "Pink Floyd/PULSE"
  assert.deepEqual(playTargets([{ rel_path: `${bd}/BDMV/STREAM/00002.m2ts` }, { rel_path: `${bd}/BDMV/STREAM/00001.m2ts` }]), [bd])
  assert.deepEqual(
    playTargets([{ rel_path: "Band/10. Encore.mkv" }, { rel_path: "Band/2. Second.mkv" }, { rel_path: "Band/1. Intro.mkv" }]),
    ["Band/1. Intro.mkv", "Band/2. Second.mkv", "Band/10. Encore.mkv"],
  )
})

test("paths are absolute and never leave the source", () => {
  assert.deepEqual(absoluteTargets("/Volumes/Music/", ["A/x.mkv", "../etc/passwd", "/tmp/y.mkv"]), ["/Volumes/Music/A/x.mkv"])
})
