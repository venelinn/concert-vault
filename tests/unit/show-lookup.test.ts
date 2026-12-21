import assert from "node:assert/strict"
import { test } from "node:test"
import { matchEpisodes, nameScore } from "../../src/lib/shows/lookup.ts"

const tmdb = (season: number, episode: number, name: string) => ({ season, episode, name, overview: `${name}.`, airDate: null })

test("names match on their words, ignoring case, punctuation and little words", () => {
  assert.equal(nameScore("The Doors Morrison Hotel", "The Doors: Morrison Hotel"), 1)
  assert.equal(nameScore("Police And Sting", "The Police & Sting"), 1)
  assert.ok(nameScore("Madonna", "Celine Dion") < 0.6)
  assert.ok(nameScore("The Doors Morrison Hotel", "The Doors") < 0.6)
})

test("episodes match by name first, then by number only for numbered files", () => {
  const theirs = [tmdb(1, 1, "The Doors"), tmdb(1, 2, "The Doors: Morrison Hotel"), tmdb(1, 3, "Episode 3")]
  const ours = [
    { concertId: "doors", season: 1, episode: 1, name: "The Doors Morrison Hotel", numbered: false },
    { concertId: "unnamed", season: 1, episode: 3, name: null, numbered: true },
    { concertId: "classic", season: 1, episode: 3, name: "Something Else", numbered: false },
  ]
  const m = matchEpisodes(ours, theirs)
  assert.equal(m.get("doors")?.episode, 2)
  assert.equal(m.get("unnamed")?.episode, 3)
  assert.equal(m.has("classic"), false)
})

import { parseNfo, parseShowNfo } from "../../src/lib/scan/nfo.ts"

test("an episode's NFO gives its plot and date, never its bare title or an episode's TMDb id", () => {
  const nfo = parseNfo(`<?xml version="1.0"?><episodedetails><title>Metallica</title><plot>Three songs.</plot><year>2020</year><uniqueid type="tmdb">999</uniqueid></episodedetails>`)!
  assert.equal(nfo.title, null)
  assert.equal(nfo.tmdbId, null)
  assert.equal(nfo.plot, "Three songs.")
  assert.equal(nfo.date, "2020")
})

test("a tvshow.nfo gives the show's plot; an empty marker file gives nothing", () => {
  assert.equal(parseShowNfo(`<tvshow><plot>About the songs.</plot></tvshow>`)?.plot, "About the songs.")
  assert.equal(parseShowNfo(""), null)
})
