import { test } from "node:test"
import assert from "node:assert/strict"
import { createLimiter, withTimeout } from "../../src/lib/scan/limit.ts"
import { parseProbeOutput } from "../../src/lib/scan/probe.ts"
import { nameFor } from "../../src/lib/scan/runner.ts"
import type { Candidate } from "../../src/lib/scan/recognize.ts"

test("limiter never runs more than N tasks at once", async () => {
  const limit = createLimiter(4)
  let active = 0
  let peak = 0
  await Promise.all(
    Array.from({ length: 30 }, () =>
      limit(async () => {
        active++
        peak = Math.max(peak, active)
        await new Promise((r) => setTimeout(r, 5))
        active--
      }),
    ),
  )
  assert.equal(peak, 4)
})

test("withTimeout falls back when a read is too slow", async () => {
  const slow = new Promise<string>((r) => setTimeout(() => r("late"), 200))
  assert.equal(await withTimeout(slow, 20, "fallback"), "fallback")
  assert.equal(await withTimeout(Promise.resolve("fast"), 200, "fallback"), "fast")
})

test("ffprobe output: duration and explicit tags; creation_time is not a concert date", () => {
  const probe = parseProbeOutput(
    JSON.stringify({ format: { duration: "8346.380000", tags: { ARTIST: "Ghost", creation_time: "2024-10-01T00:00:00Z" } } }),
  )
  assert.deepEqual({ ...probe, quality: undefined }, { artist: "Ghost", date: null, durationSeconds: 8346.38, quality: undefined })
  const dated = parseProbeOutput(JSON.stringify({ format: { tags: { DATE: "2019-07-04" } } }))
  assert.deepEqual([dated.artist, dated.date, dated.durationSeconds], [null, "2019-07-04", null])
  const bad = parseProbeOutput("not json")
  assert.deepEqual([bad.artist, bad.date, bad.durationSeconds, bad.quality.width], [null, null, null, null])
})

const file = (relPath: string) => ({ name: relPath.split("/").pop()!, relPath, size: 1, mtimeMs: 0 })

test("an artist folder holding one loose show is named from the file", () => {
  const candidate: Candidate = {
    relPath: "Bryan Adams",
    kind: "folder",
    name: "Bryan Adams",
    mediaFiles: [file("Bryan Adams/Bryan Adams - Live at BBC Radio 2 in the Park[ 2025] .mkv")],
    imageFiles: [],
    nfoFiles: [],
  }
  assert.deepEqual(nameFor(candidate), { artist: "Bryan Adams", date: "2025", venue: "Live at BBC Radio 2 in the Park", city: null })
})

test("a show folder keeps its folder name even with chapter files", () => {
  const candidate: Candidate = {
    relPath: "Bryan Adams/Bryan Adams - Live at the Royal Albert Hall [2024]",
    kind: "folder",
    name: "Bryan Adams - Live at the Royal Albert Hall [2024]",
    mediaFiles: [file("x/03. So Happy It Hurts.mkv"), file("x/04. Run To You.mkv")],
    imageFiles: [],
    nfoFiles: [],
  }
  assert.equal(nameFor(candidate).venue, "Live at the Royal Albert Hall")
})

test("extras folders take artist, date and title from the show folder above", () => {
  const c: Candidate = {
    relPath: "Madonna/Madonna - Rebel Heart Tour [2016]/EXTRAS",
    kind: "folder",
    name: "EXTRAS",
    mediaFiles: [file("a/1.mkv"), file("a/2.mkv")],
    imageFiles: [],
    nfoFiles: [],
  }
  assert.deepEqual(nameFor(c), { artist: "Madonna", date: "2016", venue: "Rebel Heart Tour", city: null })
})

test("a bare artist folder becomes the artist", () => {
  const c: Candidate = { relPath: "Tina Turner", kind: "folder", name: "Tina Turner", mediaFiles: [file("x/a.mkv"), file("x/b.mkv")], imageFiles: [], nfoFiles: [] }
  assert.equal(nameFor(c).artist, "Tina Turner")
})

test("a lone undated folder stays Unknown", () => {
  const c: Candidate = { relPath: "untitled bootleg", kind: "folder", name: "untitled bootleg", mediaFiles: [file("untitled bootleg/track01.mp3")], imageFiles: [], nfoFiles: [] }
  assert.equal(nameFor(c).artist, null)
})

test("files in an 'Artist - Collection' folder belong to that artist", () => {
  const c: Candidate = {
    relPath: "Pink Floyd/Pink Floyd - The Early Years (1965-1972)/3_DRAMATIS.ATION_1969.mkv",
    kind: "file",
    name: "3_DRAMATIS.ATION_1969.mkv",
    mediaFiles: [file("Pink Floyd/Pink Floyd - The Early Years (1965-1972)/3_DRAMATIS.ATION_1969.mkv")],
    imageFiles: [],
    nfoFiles: [],
  }
  assert.deepEqual(nameFor(c), { artist: "Pink Floyd", date: "1969", venue: "3 DRAMATIS ATION", city: null })
  // Files that already name the artist are untouched.
  const m: Candidate = { ...c, relPath: "Metallica - Live/Metallica - Global Citizen [2022].mkv", name: "Metallica - Global Citizen [2022].mkv" }
  assert.equal(nameFor(m).artist, "Metallica")
})

test("a show folder named after its artist folder: parent is the artist, disc markers dropped", () => {
  for (const disc of ["BD1", "BD2"]) {
    const c: Candidate = {
      relPath: `David Gilmour/David Gilmour Live at the Circus Maximus ${disc}`,
      kind: "folder",
      name: `David Gilmour Live at the Circus Maximus ${disc}`,
      mediaFiles: disc === "BD1" ? [file("x/00001.m2ts")] : [file("x/a.m2ts"), file("x/b.m2ts")],
      imageFiles: [],
      nfoFiles: [],
    }
    assert.deepEqual(nameFor(c), { artist: "David Gilmour", date: null, venue: "Live at the Circus Maximus", city: null }, disc)
  }
  const pf: Candidate = { relPath: "Pink Floyd/Pink Floyd Shine On Live", kind: "folder", name: "Pink Floyd Shine On Live", mediaFiles: [file("x/a.mkv"), file("x/b.mkv")], imageFiles: [], nfoFiles: [] }
  assert.equal(nameFor(pf).artist, "Pink Floyd")
  assert.equal(nameFor(pf).venue, "Shine On Live")
})

test("a / typed in Finder (stored as :) comes back as /: AC:DC is AC/DC", () => {
  const c: Candidate = { relPath: "AC:DC/AC:DC - Stiff Upper Lip", kind: "folder", name: "AC:DC - Stiff Upper Lip", mediaFiles: [file("x/a.mkv"), file("x/b.mkv")], imageFiles: [], nfoFiles: [] }
  assert.deepEqual(nameFor(c), { artist: "AC/DC", date: null, venue: "Stiff Upper Lip", city: null })
})
