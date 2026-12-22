import assert from "node:assert/strict"
import { test } from "node:test"
import { applyOrder, buildCollections, seriesReasons, suggestDocumentaries, suggestSeries, type CollectionConcert, type Facts } from "../../src/lib/collections/build.ts"
import { SERIES, tidy } from "../../src/lib/collections/definitions.ts"

const c = (id: string, o: Partial<CollectionConcert> = {}): CollectionConcert => ({ id, artist: null, title: null, name: null, venue: null, date: null, contentType: null, ...o })
const def = (slug: string) => SERIES.find((s) => s.slug === slug)!
const facts = (o: Partial<Facts> = {}): Facts => ({ genres: [], keywords: [], companies: [], ...o })

test("tidy: case, accents and punctuation", () => {
  assert.equal(tidy("Live @ Rock In Rio"), "live rock in rio")
  assert.equal(tidy("Rock in Río, 2001"), "rock in rio 2001")
})

test("MTV Unplugged: name, TMDb keyword, studio only with something else; Almost Unplugged is not it", () => {
  const u = def("mtv-unplugged")
  assert.deepEqual(seriesReasons(u, c("a", { title: "Bryan Adams: MTV Unplugged" }), undefined), [{ kind: "name", phrase: "unplugged" }])
  assert.deepEqual(seriesReasons(u, c("b", { title: "Europe: Almost Unplugged" }), undefined), [])
  assert.deepEqual(seriesReasons(u, c("c", { title: "Some show" }), facts({ companies: ["mtv"] })), [])
  assert.deepEqual(seriesReasons(u, c("d", { title: "Kiss: Unplugged" }), facts({ companies: ["mtv"] })).map((r) => r.kind), ["name", "studio"])
  assert.deepEqual(seriesReasons(u, c("e", { title: "Live" }), facts({ keywords: ["mtv unplugged"] })), [{ kind: "keyword", value: "mtv unplugged" }])
})

test("a studio that makes only one series is enough on its own (Isis Productions, the Dark Side making-of)", () => {
  const isis = { slug: "isis", name: "Isis", phrases: ["isis series"], studios: ["isis productions"], studioAlone: true }
  assert.deepEqual(seriesReasons(isis, c("p", { title: "Pink Floyd - The Making of The Dark Side of the Moon" }), facts({ companies: ["isis productions"] })), [{ kind: "studio", value: "isis productions" }])
})

test("suggestions skip answered ones; documentaries need TMDb's genre, a documentary keyword and no concert keyword", () => {
  const concerts = [c("a", { title: "MTV Unplugged" }), c("b", { title: "Unplugged" }), c("d", { title: "Story" })]
  const f = new Map([
    ["9", facts({ genres: ["music", "documentary"], keywords: ["behind the scenes"] })],
    ["8", facts({ genres: ["documentary"], keywords: ["concert film", "music documentary"] })],
    ["7", facts({ genres: ["documentary"] })],
  ])
  concerts.push(c("e", { title: "Live at Pompeii" }), c("f", { title: "No keywords" }))
  const ids = new Map([["d", "9"], ["e", "8"], ["f", "7"]])
  assert.deepEqual(suggestSeries(concerts, f, ids, new Set(["b|mtv-unplugged"])).map((s) => s.concertId), ["a"])
  assert.deepEqual(suggestDocumentaries(concerts, f, ids, new Set()), ["d"])
  assert.deepEqual(suggestDocumentaries(concerts, f, ids, new Set(["d|documentary"])), [])
})

test("collections: 3 or more, oldest first, starters shown, ticks win", () => {
  const concerts = [
    c("1", { venue: "Rock in Rio", date: "2001-01-12" }),
    c("2", { title: "Live @ Rock In Rio", date: "1985-01-11" }),
    c("3", { venue: "Rock In Rio, Rio de Janeiro", date: "2011-09-25" }),
    c("4", { venue: "Wacken", date: "2010-08-01", contentType: "film" }),
    c("5", { contentType: "film", date: "1984-05-01" }),
    c("6", { contentType: "film" }),
  ]
  const yes = new Map([["1", ["mtv-unplugged"]], ["2", ["mtv-unplugged"]], ["3", ["mtv-unplugged"]]])
  const all = buildCollections(concerts, yes, new Map([["festival-rock-in-rio", true], ["documentary", false]]))
  const byId = new Map(all.map((x) => [x.id, x]))
  assert.deepEqual(byId.get("festival-rock-in-rio")?.concertIds, ["2", "1", "3"])
  assert.equal(byId.get("festival-rock-in-rio")?.shown, true)
  assert.equal(byId.get("festival-wacken"), undefined)
  assert.equal(byId.get("documentary")?.shown, false)
  assert.deepEqual(byId.get("documentary")?.concertIds, ["5", "4", "6"])
  assert.equal(byId.get("series-mtv-unplugged")?.shown, true)
  assert.equal(byId.get("series-mtv-unplugged")?.name, "MTV Unplugged")
  assert.equal(byId.get("decade-1980s"), undefined)
})

test("Folders: one collection per source with everything found in it, oldest first, shown only when ticked", () => {
  const concerts = [
    c("a", { sourceId: "lea", date: "2021" }),
    c("b", { sourceId: "lea", date: "2018" }),
    c("d", { sourceId: "lea" }),
    c("e", { sourceId: "hd", date: "1990" }),
  ]
  const folders = [{ id: "lea", name: "Lea" }, { id: "hd", name: "HD" }]
  const off = new Map(buildCollections(concerts, new Map(), new Map(), folders).map((x) => [x.id, x]))
  assert.deepEqual(off.get("folder-lea")?.concertIds, ["b", "a", "d"])
  assert.equal(off.get("folder-lea")?.name, "Lea")
  assert.equal(off.get("folder-lea")?.category, "folder")
  assert.equal(off.get("folder-lea")?.shown, false)
  assert.equal(off.get("folder-hd"), undefined)
  const on = buildCollections(concerts, new Map(), new Map([["folder-lea", true]]), folders)
  assert.equal(on.find((x) => x.id === "folder-lea")?.shown, true)
})

test("The owner's order: placed ones keep their places, new ones follow oldest first, gone ones drop out", () => {
  assert.deepEqual(applyOrder(["a", "b", "c"], undefined), ["a", "b", "c"])
  assert.deepEqual(applyOrder(["a", "b", "c", "d"], ["c", "x", "a"]), ["c", "a", "b", "d"])
  const built = buildCollections([c("1", { contentType: "film", date: "2001" }), c("2", { contentType: "film", date: "1999" }), c("3", { contentType: "film", date: "2005" })], new Map(), new Map(), [], new Map([["documentary", ["3", "1"]]]))
  const doc = built.find((x) => x.id === "documentary")
  assert.deepEqual(doc?.concertIds, ["3", "1", "2"])
  assert.equal(doc?.ordered, true)
})
