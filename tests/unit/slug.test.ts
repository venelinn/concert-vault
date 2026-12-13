import { test } from "node:test"
import assert from "node:assert/strict"
import { concertSlug, coverSearchQuery, parseConcertParam, slugify, stripArtistPrefix } from "../../src/lib/slug.ts"

const id = "374cb2ea-0e2c-4f3c-bbed-e5461c51b39f"

test("slugs are readable, accent-free and end with the short id", () => {
  assert.equal(slugify("Sigur Rós – Heima & Friends!"), "sigur-ros-heima-and-friends")
  // Cyrillic names get a Latin slug instead of an empty one.
  assert.equal(slugify("Лили Иванова"), "lili-ivanova")
  assert.equal(slugify("Щурците"), "shturtsite")
  assert.equal(slugify("ФСБ"), "fsb")
  assert.equal(slugify("Фондацията"), "fondatsiyata")
  assert.equal(
    concertSlug({ id, artist: "Roger Waters", title: "This Is Not A Drill", venue: "O2 Arena", date: "2023-05-25" }),
    "roger-waters-this-is-not-a-drill-2023-374cb2ea",
  )
  assert.equal(concertSlug({ id, artist: null, title: null, venue: null, date: null }), "374cb2ea")
  // TMDb titles often repeat the band.
  assert.equal(
    concertSlug({ id, artist: "Roger Waters", title: "Roger Waters: This Is Not a Drill - Live from Prague", venue: null, date: "2023" }),
    "roger-waters-this-is-not-a-drill-live-from-prague-2023-374cb2ea",
  )
  assert.equal(stripArtistPrefix("Def Leppard - Diamond Star Heroes", "Def Leppard"), "Diamond Star Heroes")
  assert.equal(stripArtistPrefix("Live at Wembley", "Queen"), "Live at Wembley")
})

test("route params resolve from slugs and old UUID links", () => {
  assert.deepEqual(parseConcertParam("roger-waters-this-is-not-a-drill-2023-374cb2ea"), { prefix: "374cb2ea" })
  assert.deepEqual(parseConcertParam("374cb2ea"), { prefix: "374cb2ea" })
  assert.deepEqual(parseConcertParam(id), { uuid: id })
  assert.equal(parseConcertParam("not-a-concert"), null)
})

test("coverSearchQuery: artist + show, never the artist twice", () => {
  // The reported case: a corrected show that already names the artist.
  assert.equal(
    coverSearchQuery("Momentary Lapses", "Pink Floyd: Momentary Lapses - The True Story of Pink Floyd", "Momentary Lapses - The True Story of Pink Floyd", true),
    "Momentary Lapses - The True Story of Pink Floyd",
  )
  assert.equal(coverSearchQuery("Roger Waters", "Roger Waters: This Is Not a Drill", null, false), "Roger Waters This Is Not a Drill")
  assert.equal(coverSearchQuery("Pink Floyd", "Pink Floyd: Pulse", "Earls Court", true), "Pink Floyd Earls Court")
  assert.equal(coverSearchQuery("Queen", null, "Wembley Stadium", false), "Queen Wembley Stadium")
  assert.equal(coverSearchQuery("Queen", null, null, false), "Queen")
})
