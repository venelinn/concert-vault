import assert from "node:assert/strict"
import { test } from "node:test"
import { episodeTitle, numberedEpisode, showEpisodes } from "../../src/lib/shows/episodes.ts"

test("numbered episodes: season, episode and the subject before the release tags", () => {
  assert.deepEqual(numberedEpisode("The.Story.Of.The.Songs.S01E01.Madonna.1080p.HDTV.H264-CBFM.mkv"), { season: 1, episode: 1, subject: "Madonna" })
  assert.deepEqual(numberedEpisode("The.Story.Of.The.Songs.S01E02.Celine.Dion.iNTERNAL.1080p.HDTV.H264-CBFM.mkv"), { season: 1, episode: 2, subject: "Celine Dion" })
  assert.deepEqual(numberedEpisode("Into.The.Void.Life.Death.and.Heavy.Metal.S01E03.1080p.WEB.h264-GRACE[EZTVx.to].mkv"), { season: 1, episode: 3, subject: null })
  assert.deepEqual(numberedEpisode("Show 2x05 Something.mp4"), { season: 2, episode: 5, subject: "Something" })
  assert.equal(numberedEpisode("U2 - Live 1987.mkv"), null)
})

test("a folder of numbered episodes is a show; part-numbered files are one concert", () => {
  const eps = showEpisodes("The Story Of The Songs", ["The.Story.Of.The.Songs.S01E01.Madonna.1080p.mkv", "The.Story.Of.The.Songs.S01E05.Metallica.1080p.mkv"])
  assert.equal(eps?.get("The.Story.Of.The.Songs.S01E05.Metallica.1080p.mkv")?.subject, "Metallica")
  assert.equal(showEpisodes("U2 - Rattle and Hum", ["U2 - Rattle and Hum - Part 1.mkv", "U2 - Rattle and Hum - Part 2.mkv"]), null)
  assert.equal(showEpisodes("Concert", ["Concert - CD1.flac", "Concert - CD2.flac"]), null)
  assert.equal(showEpisodes("Show", ["Show.S01E01.mkv"]), null)
  assert.equal(showEpisodes("Mixed", ["Mixed.S01E01.mkv", "Bonus.mkv"]), null)
})

test("artist folders of concerts are not shows; a tvshow.nfo marks one", () => {
  const files = ["Classic Albums - U2 - The Joshua Tree.mp4", "Classic Albums - British Steel.mp4", "Classic Albums - Pink Floyd - The Making Of Dark Side Of The Moon (2003).mkv"]
  assert.equal(showEpisodes("Classic Albums", files), null)
  assert.equal(showEpisodes("Metallica", ["Metallica - Live at Maida Vale [2016].mkv", "Metallica - Quebec Magnetic.mkv"]), null)
  const eps = showEpisodes("Classic Albums", files, true)!
  const joshua = eps.get("Classic Albums - U2 - The Joshua Tree.mp4")!
  assert.equal(joshua.episode, 3)
  assert.equal(joshua.artist, "U2")
  assert.equal(eps.get("Classic Albums - Pink Floyd - The Making Of Dark Side Of The Moon (2003).mkv")!.subject, "Pink Floyd - The Making Of Dark Side Of The Moon")
  assert.equal(eps.get("Classic Albums - British Steel.mp4")!.artist, null)
})

test("titles", () => {
  assert.equal(episodeTitle({ show: "The Story Of The Songs", season: 1, episode: 1, subject: "Madonna", artist: null }), "The Story Of The Songs: Madonna")
  assert.equal(episodeTitle({ show: "Into The Void", season: 1, episode: 3, subject: null, artist: null }), "Into The Void – Episode 3")
})
