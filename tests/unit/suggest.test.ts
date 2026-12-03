import assert from "node:assert/strict"
import { test } from "node:test"
import { buildSuggestIndex, suggest } from "../../src/lib/search/suggest.ts"

const index = buildSuggestIndex({
  bands: [
    { name: "Metallica", slug: "metallica", concerts: 17 },
    { name: "Megadeth", slug: "megadeth", concerts: 6 },
    { name: "Black Sabbath", slug: "black-sabbath", concerts: 3 },
  ],
  concerts: [
    { label: "S&M", artist: "Metallica", year: "1999", href: "/concerts/metallica-s-m-1999-aaaaaaaa" },
    { label: "Live Shit: Binge & Purge", artist: "Metallica", year: "1993", href: "/concerts/b" },
    { label: "Rust in Peace Live", artist: "Megadeth", year: "1990", href: "/concerts/c" },
    { label: "Metal Hammer Awards", artist: "Various", year: "2005", href: "/concerts/d" },
  ],
})

test("bands come first, then concerts; prefix matches rank first", () => {
  const out = suggest(index, "meta")
  assert.deepEqual(out.map((e) => e.label), ["Metallica", "Live Shit: Binge & Purge", "S&M", "Metal Hammer Awards"])
  assert.equal(out[0].kind, "band")
  assert.equal(out[0].href, "/artists/metallica")
})

test("every word must match, accents and case ignored", () => {
  assert.deepEqual(suggest(index, "MEGADETH rúst").map((e) => e.label), ["Rust in Peace Live"])
  assert.deepEqual(suggest(index, "metallica 1999").map((e) => e.label), ["S&M"])
})

test("empty query and limits", () => {
  assert.deepEqual(suggest(index, "   "), [])
  assert.equal(suggest(index, "e", { bands: 1, concerts: 1 }).length, 2)
})
