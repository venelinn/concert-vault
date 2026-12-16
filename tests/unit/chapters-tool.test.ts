import assert from "node:assert/strict"
import { test } from "node:test"
import { chapterVideos, mainVideo, pageUrl, toolArgs } from "../../src/lib/chapters/tool.ts"

test("the longest video long enough to be a concert is the one to chapter", () => {
  const files = [
    { rel_path: "Show/extras.mkv", duration_seconds: 1500 },
    { rel_path: "Show/concert.mkv", duration_seconds: 6000 },
    { rel_path: "Show/album.flac", duration_seconds: 9000 },
  ]
  assert.equal(mainVideo(files), "Show/concert.mkv")
  assert.equal(mainVideo([{ rel_path: "clip.mp4", duration_seconds: 240 }]), null)
  assert.equal(mainVideo([{ rel_path: "unknown.mkv", duration_seconds: null }]), null)
})

test("a short video that already has chapters can have them named", () => {
  const chapters = JSON.stringify([{ start: 0, end: 200, title: "Епизод 01" }, { start: 200, end: 400, title: "Епизод 02" }])
  assert.equal(mainVideo([{ rel_path: "promo.mkv", duration_seconds: 960, chapters }]), "promo.mkv")
  assert.equal(mainVideo([{ rel_path: "promo.mkv", duration_seconds: 960, chapters: null }]), null)
  assert.equal(mainVideo([{ rel_path: "promo.mkv", duration_seconds: 960, chapters: "[]" }]), null)
})

test("a concert on several discs has a video to chapter per disc, in name order", () => {
  const files = [
    { rel_path: "Show/Show - DVD10.mkv", duration_seconds: 3000 },
    { rel_path: "Show/Show - DVD2.mkv", duration_seconds: 3200 },
    { rel_path: "Show/Show - DVD1.mkv", duration_seconds: 3400 },
    { rel_path: "Show/clip.mkv", duration_seconds: 240 },
    { rel_path: "Show/album.flac", duration_seconds: 9000 },
  ]
  assert.deepEqual(chapterVideos(files), ["Show/Show - DVD1.mkv", "Show/Show - DVD2.mkv", "Show/Show - DVD10.mkv"])
  assert.equal(mainVideo(files), "Show/Show - DVD1.mkv")
  assert.deepEqual(chapterVideos([{ rel_path: "clip.mp4", duration_seconds: 240 }]), [])
})

test("the tool is started with the video and only the details it may look up", () => {
  const args = toolArgs({ concertId: "abc", videoPath: "/media/Band - Show.mkv", artist: " Band ", date: "2001-09", venue: null, city: "Dublin" })
  assert.deepEqual(args, ["app", "/media/Band - Show.mkv", "--no-open", "--out", "out/vault/abc", "--artist", "Band", "--date", "2001", "--city", "Dublin"])
  assert.deepEqual(toolArgs({ concertId: "abc", videoPath: "/v.mkv", artist: null, date: "2001-09-01", venue: null, city: null }).slice(5), ["--date", "2001-09-01"])
})

test("the page address is read from the tool's output, local addresses only", () => {
  assert.equal(pageUrl("Drafting…\nPage: http://127.0.0.1:50937/?k=0cdf9a00\nChanges are saved"), "http://127.0.0.1:50937/?k=0cdf9a00")
  assert.equal(pageUrl("Page: http://example.com/?k=abc\n"), null)
  assert.equal(pageUrl("still starting"), null)
})
