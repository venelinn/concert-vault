import { test } from "node:test"
import assert from "node:assert/strict"
import { tvPlaylist } from "../../src/lib/tv/playlist.ts"

const f = (rel_path: string, bytes = 1) => ({ rel_path, bytes })
const paths = (files: { rel_path: string }[]) => files.map((x) => x.rel_path)

test("loose files play in natural order", () => {
  assert.deepEqual(paths(tvPlaylist([f("B/10. Encore.mkv"), f("B/2. Second.mkv"), f("B/1. Intro.mkv")])), ["B/1. Intro.mkv", "B/2. Second.mkv", "B/10. Encore.mkv"])
})

test("a Blu-ray folder plays only its largest stream (the main feature)", () => {
  const bd = "Pink Floyd/PULSE/BDMV/STREAM"
  assert.deepEqual(paths(tvPlaylist([f(`${bd}/00001.m2ts`, 50), f(`${bd}/00002.m2ts`, 9000), f(`${bd}/00003.m2ts`, 10)])), [`${bd}/00002.m2ts`])
})

test("two discs each give their main feature, in disc order, before loose files", () => {
  const d1 = "Show/Disc 1/BDMV/STREAM"
  const d2 = "Show/Disc 2/BDMV/STREAM"
  const out = tvPlaylist([f("Show/Bonus.mkv"), f(`${d2}/00005.m2ts`, 700), f(`${d1}/00001.m2ts`, 800), f(`${d1}/00009.m2ts`, 5), f(`${d2}/00001.m2ts`, 1)])
  assert.deepEqual(paths(out), [`${d1}/00001.m2ts`, `${d2}/00005.m2ts`, "Show/Bonus.mkv"])
})

test("no files, no playlist", () => {
  assert.deepEqual(tvPlaylist([]), [])
})
