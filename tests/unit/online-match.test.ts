import { test } from "node:test"
import assert from "node:assert/strict"
import { pickMovie, titleScore } from "../../src/lib/online/match.ts"

test("title matching ignores filler words, punctuation and case", () => {
  assert.ok(titleScore("Rite Here Rite Now", "Ghost: Rite Here Rite Now") >= 0.6)
  assert.ok(titleScore("Live at the Royal Albert Hall", "Bryan Adams - Live at the Royal Albert Hall") > 0.5)
  assert.equal(titleScore("Rock in Rio", "Mamma Mia!"), 0)
})

test("pickMovie: title must match and year may differ by at most one", () => {
  const results = [
    { id: 1, title: "Rite Here Rite Now", release_date: "2024-06-20", poster_path: "/a.jpg", overview: "Ghost's first feature film." },
    { id: 2, title: "Rite Here Rite Now", release_date: "2019-01-01", poster_path: "/b.jpg", overview: "Ghost" },
    { id: 3, title: "Something Else", release_date: "2024-01-01", poster_path: "/c.jpg", overview: "Ghost" },
  ]
  assert.equal(pickMovie(results, { artist: "Ghost", title: "Rite Here Rite Now", year: 2024 })?.id, 1)
  assert.equal(pickMovie(results, { artist: "Ghost", title: "Rite Here Rite Now", year: 2025 })?.id, 1) // released the year after
  assert.equal(pickMovie(results, { artist: "Ghost", title: "Rite Here Rite Now", year: 2010 }), null)
  assert.equal(pickMovie([{ id: 9, title: "Rite Here Rite Now", poster_path: null }], { artist: null, title: "Rite Here Rite Now", year: null }), null)
})

test("pickMovie: the artist must appear in the result (no ballet for Roger Waters' Us + Them)", () => {
  const results = [
    { id: 1, title: "Them/Us", release_date: "2019-05-01", poster_path: "/ballet.jpg", overview: "A dance piece." },
    { id: 2, title: "Roger Waters: Us + Them", release_date: "2019-10-02", poster_path: "/rw.jpg", overview: "Concert film." },
  ]
  assert.equal(pickMovie(results, { artist: "Roger Waters", title: "Us + Them", year: 2019 })?.id, 2)
  assert.equal(pickMovie([results[0]], { artist: "Roger Waters", title: "Us + Them", year: 2019 }), null)
})
