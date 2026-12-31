import { test } from "node:test"
import assert from "node:assert/strict"
import { buildSetlist, chapterFiles, formatClock, namedChapters, ogmChapters, parseOgmChapters, trackTitle } from "../../src/lib/setlist.ts"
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
  assert.equal(buildSetlist([{ rel_path: "x.mkv", duration_seconds: 1, chapters: ch(["Епизод 01", "Епизод 02", "Епизод 03"]) }]), null)
  assert.equal(buildSetlist([{ rel_path: "x.mkv", duration_seconds: 1, chapters: ch(["Episode 1", "episode 2", "Part 3"]) }]), null)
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

test("chapters named after their start time are not a setlist", () => {
  const stamps = [0, 239.4, 451.3, 561.3].map((s, i, a) => ({ start: s, end: a[i + 1] ?? 600, title: `00:0${Math.floor(s / 60)}:00.000` }))
  assert.equal(namedChapters({ chapters: stamps }), null)
})

test("parseOgmChapters reads back what ogmChapters writes", () => {
  const chapters = [
    { start: 0, end: 239.439, title: "Last Day of Rehearsals" },
    { start: 239.439, end: 451.284, title: "Santiago: Opening Night" },
    { start: 451.284, end: 600, title: "Planning Havana" },
  ]
  const back = parseOgmChapters(ogmChapters(chapters), 600)
  assert.deepEqual(back.map((c) => c.title), chapters.map((c) => c.title))
  assert.deepEqual(back.map((c) => c.start), [0, 239.439, 451.284])
  assert.equal(back[2].end, 600)
})

test("two songs are enough; 'Band - Song - Show' names count", () => {
  const madonna = buildSetlist([
    { rel_path: "Madonna/02.   Like A Prayer.mkv", duration_seconds: 279, chapters: null },
    { rel_path: "Madonna/01.   An Excerpt from “Tears Of A Clown”.mkv", duration_seconds: 896, chapters: null },
  ])
  assert.deepEqual(madonna?.parts[0].entries.map((e) => e.title), ["An Excerpt from “Tears Of A Clown”", "Like A Prayer"])
  const dokken = buildSetlist([
    { rel_path: "Dokken/Dokken - Walk Away - Live from the Sun.mp4", duration_seconds: 297, chapters: null },
    { rel_path: "Dokken/Dokken - Will the sun Rise - Live from the Sun.mp4", duration_seconds: 261, chapters: null },
  ])
  assert.deepEqual(dokken?.parts[0].entries.map((e) => e.title), ["Walk Away", "Will the sun Rise"])
  // A film with one bonus clip is not a setlist.
  assert.equal(buildSetlist([{ rel_path: "a/The Movie.mkv", duration_seconds: 6000, chapters: null }, { rel_path: "a/01. Trailer.mkv", duration_seconds: 120, chapters: null }]), null)
})

test("disc rips: songs named by one-chapter files, menus skipped, bundled songs as their own part", () => {
  const one = (title: string, d: number) => JSON.stringify([{ start: 0, end: d, title }])
  const s = buildSetlist([
    { rel_path: "BD5/00000.m2ts", duration_seconds: 270, chapters: one("Learning to Fly (video)", 270) },
    { rel_path: "BD5/00001.m2ts", duration_seconds: 325, chapters: one("Marooned (video)", 325) },
    { rel_path: "BD5/00026.m2ts", duration_seconds: 1, chapters: null },
    { rel_path: "BD5/00027.m2ts", duration_seconds: 35, chapters: null },
    { rel_path: "BD5/00031.m2ts", duration_seconds: 949, chapters: ch(["A Great Day for Freedom (v1)", "A Great Day for Freedom (v2)", "Lost for Words"]) },
  ])
  assert.equal(s?.source, "chapters")
  assert.deepEqual(s?.parts.map((p) => [p.label, p.entries.map((e) => e.title)]), [
    [null, ["Learning to Fly (video)", "Marooned (video)"]],
    [null, ["A Great Day for Freedom (v1)", "A Great Day for Freedom (v2)", "Lost for Words"]],
  ])
})

test("everyChapterNamed: all chapters need a real name, and there must be two", async () => {
  const { everyChapterNamed } = await import("../../src/lib/setlist.ts")
  const ch = (...titles: (string | null)[]) => ({ chapters: titles.map((title, i) => ({ start: i * 60, end: null, title })) })
  assert.equal(everyChapterNamed(ch("Badge", "Layla")), true)
  assert.equal(everyChapterNamed(ch("Badge", "Chapter 02")), false)
  assert.equal(everyChapterNamed(ch("Badge", null)), false)
  assert.equal(everyChapterNamed(ch("Badge")), false)
  assert.equal(everyChapterNamed({ chapters: null }), false)
})

test("published chapter downloads: one OGM file per video with named chapters, named after the concert", () => {
  const file = (rel_path: string, titles: (string | null)[]) => ({ rel_path, duration_seconds: 3600, chapters: ch(titles) })
  const one = chapterFiles([file("001. Olympia.mkv", ["Synchronicity II", "Englishman in New York", "Fields of Gold"])], "Sting - l'Olympia: Paris (2017)")
  assert.equal(one.length, 1)
  assert.equal(one[0].fileName, "Sting - l'Olympia Paris (2017).chapters.txt")
  assert.equal(
    one[0].text,
    "CHAPTER01=00:00:00.000\nCHAPTER01NAME=Synchronicity II\nCHAPTER02=00:04:00.000\nCHAPTER02NAME=Englishman in New York\nCHAPTER03=00:08:00.000\nCHAPTER03NAME=Fields of Gold\n",
  )
  // Several videos: one file each, with the part; a video without song names gets none.
  const parts = chapterFiles(
    [file("CD2/b.mkv", ["Song D", "Song E", "Song F"]), file("CD1/a.mkv", ["Song A", "Song B", "Song C"]), file("extra.mkv", [null, null, null])],
    "Band - Show",
  )
  assert.equal(parts.length, 2)
  assert.ok(parts[0].fileName.startsWith("Band - Show - "))
  assert.ok(parts[0].text.includes("Song A"))
  assert.deepEqual(chapterFiles([file("x.mkv", ["Chapter 1", "Chapter 2", "Chapter 3"])], "X"), [])
})
