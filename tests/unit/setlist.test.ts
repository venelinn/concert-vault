import { test } from "node:test"
import assert from "node:assert/strict"
import { buildSetlist, formatClock, trackTitle } from "../../src/lib/setlist.ts"
import { parseProbeOutput } from "../../src/lib/scan/probe.ts"

test("ffprobe chapters are read with titles and times", () => {
  const info = parseProbeOutput(JSON.stringify({
    format: { duration: "5400" },
    streams: [],
    chapters: [
      { start_time: "0.000000", end_time: "305.5", tags: { title: "The Best" } },
      { start_time: "305.5", end_time: "600", tags: { title: "Nutbush City Limits" } },
      { start_time: "600", end_time: "900", tags: {} },
    ],
  }))
  assert.deepEqual(info.quality.chapters, [
    { start: 0, end: 305.5, title: "The Best" },
    { start: 305.5, end: 600, title: "Nutbush City Limits" },
    { start: 600, end: 900, title: null },
  ])
})

const ch = (titles: (string | null)[]) => JSON.stringify(titles.map((title, i) => ({ start: i * 240, end: (i + 1) * 240, title })))

test("named chapters become the setlist; unnamed or generic ones don't", () => {
  const s = buildSetlist([{ rel_path: "Tina/Tina Turner - At the BBC.mkv", duration_seconds: 4000, chapters: ch(["The Best", "Nutbush City Limits", "Steamy Windows", "Proud Mary"]) }])
  assert.equal(s?.source, "chapters")
  assert.deepEqual(s?.parts[0].entries.slice(0, 2), [{ title: "The Best", start: 0, duration: 240 }, { title: "Nutbush City Limits", start: 240, duration: 240 }])
  assert.equal(buildSetlist([{ rel_path: "x.mkv", duration_seconds: 1, chapters: ch([null, null]) }]), null)
  assert.equal(buildSetlist([{ rel_path: "x.mkv", duration_seconds: 1, chapters: ch(["Chapter 01", "Chapter 02", "Chapter 03"]) }]), null)
})

test("one file per song: numbered files in order, with durations", () => {
  const files = ["03. Easier Said Than Done .mkv", "01. Love Will Set You Free .mkv", "02. Steal Your Heart Away .mkv", "10. Treat Me Right.mkv"].map((n) => ({ rel_path: `Whitesnake/Live/${n}`, duration_seconds: 200, chapters: null }))
  const s = buildSetlist(files)
  assert.equal(s?.source, "files")
  assert.deepEqual(s?.parts[0].entries.map((e) => e.title), ["Love Will Set You Free", "Steal Your Heart Away", "Easier Said Than Done", "Treat Me Right"])
  assert.equal(buildSetlist([{ rel_path: "a/movie.mkv", duration_seconds: 1, chapters: null }]), null)
})

test("titles and clocks", () => {
  assert.equal(trackTitle("A/B/07_-_Comfortably_Numb.flac"), "Comfortably Numb")
  assert.equal(trackTitle("d1t03. Dark Star.flac"), "Dark Star")
  assert.equal(formatClock(185), "3:05")
  assert.equal(formatClock(3723), "1:02:03")
})
