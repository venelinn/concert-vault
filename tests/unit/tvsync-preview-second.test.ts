import assert from "node:assert/strict"
import { test } from "node:test"
import { previewSecond, previewsFor, songsOf, type PreviewFile } from "../../src/lib/tvsync/preview-second.ts"

const file = (over: Partial<PreviewFile>): PreviewFile => ({ id: "f", durationSeconds: 600, videoCodec: "h264", title: null, chapters: [], ...over })

test("previewSecond: a third into the song, at most 15 s, never past its end", () => {
  const files = [file({ chapters: [{ start: 0, title: "A" }, { start: 30, title: "B" }, { start: 300, title: "C" }] })]
  const songs = songsOf(files)
  assert.deepEqual(songs.map((s) => previewSecond(songs, s, files)), [10, 45, 315])
})

test("previewSecond: last song ends at the file's end; one song per file starts at 0", () => {
  const files = [file({ id: "a", title: "One", durationSeconds: 6 }), file({ id: "b", title: "Two", durationSeconds: null })]
  const songs = songsOf(files)
  assert.deepEqual(songs.map((s) => previewSecond(songs, s, files)), [2, 15])
})

test("previewsFor: skips audio-only files and files without songs, no duplicates", () => {
  const files = [
    file({ id: "v", chapters: [{ start: 0, title: "A" }, { start: 0.2, title: "A again" }] }),
    file({ id: "audio", videoCodec: null, title: "Song" }),
    file({ id: "untitled" }),
  ]
  assert.deepEqual(previewsFor(files), [{ fileId: "v", second: 0 }, { fileId: "v", second: 15 }])
})
