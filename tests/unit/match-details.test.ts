import { test } from "node:test"
import assert from "node:assert/strict"
import { detailsFromMatch } from "../../src/lib/fix/match-details.ts"

const PRIEST = {
  title: "Judas Priest: Rising in the East",
  overview:
    "Rising in the East is a live DVD of Judas Priest performing a concert in Tokyo's Nippon Budokan filmed in May 2005. Track listing The Hellion / Electric Eye / Metal Gods",
  tagline: "Nippon Budokan in Tokyo, Japan in May 2005",
  released: "2005-11-08",
}
const EMPTY = { date: null, venue: null, city: null }

test("the date the text names wins over the release date", () => {
  const filled = detailsFromMatch(PRIEST, EMPTY, 2026)
  assert.deepEqual(filled.find((f) => f.field === "date"), { field: "date", value: "2005-05", from: "text" })
  assert.deepEqual(filled.find((f) => f.field === "city"), { field: "city", value: "Tokyo", from: "text" })
})

test("the tagline alone is read for the date", () => {
  const filled = detailsFromMatch({ ...PRIEST, overview: null }, EMPTY, 2026)
  assert.deepEqual(filled.find((f) => f.field === "date"), { field: "date", value: "2005-05", from: "text" })
})

test("the release year is the last resort, and says so", () => {
  const filled = detailsFromMatch({ title: "Queen Rock Montreal", overview: null, tagline: null, released: "2007-10-29" }, EMPTY, 2026)
  assert.deepEqual(filled, [
    { field: "date", value: "2007", from: "release" },
    { field: "city", value: "Montreal", from: "text" },
  ])
})

test("a date already set is kept; the release year never replaces it", () => {
  const filled = detailsFromMatch({ title: "X", overview: null, tagline: null, released: "2007" }, { date: "1981-11", venue: null, city: null }, 2026)
  assert.equal(filled.find((f) => f.field === "date"), undefined)
})

test("a set year is made more precise when the text agrees", () => {
  const filled = detailsFromMatch(PRIEST, { date: "2005", venue: null, city: null }, 2026)
  assert.deepEqual(filled.find((f) => f.field === "date"), { field: "date", value: "2005-05", from: "text" })
})

test("a set date in another year is not touched", () => {
  const filled = detailsFromMatch(PRIEST, { date: "2004", venue: null, city: null }, 2026)
  assert.equal(filled.find((f) => f.field === "date"), undefined)
})

test("a set city is kept", () => {
  const filled = detailsFromMatch(PRIEST, { date: null, venue: null, city: "Osaka" }, 2026)
  assert.equal(filled.find((f) => f.field === "city"), undefined)
})

test("nothing to go on: nothing filled", () => {
  assert.deepEqual(detailsFromMatch({ title: "Something", overview: null, tagline: null, released: null }, EMPTY, 2026), [])
})
