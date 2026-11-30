import { test } from "node:test"
import assert from "node:assert/strict"
import { parseName } from "../../src/lib/parse/name.ts"

const cases: [string, boolean, ReturnType<typeof parseName>][] = [
  ["Radiohead - 1997-06-28 - Glastonbury, Pilton", false, { artist: "Radiohead", date: "1997-06-28", venue: "Glastonbury", city: "Pilton" }],
  ["Sigur Rós - 2008-11-21 - Alexandra Palace, London", false, { artist: "Sigur Rós", date: "2008-11-21", venue: "Alexandra Palace", city: "London" }],
  ["The Rolling Stones - 1972-07-26 - MSG, New York", false, { artist: "The Rolling Stones", date: "1972-07-26", venue: "MSG", city: "New York" }],
  ["1997-06-28 Radiohead - Glastonbury", false, { artist: "Radiohead", date: "1997-06-28", venue: "Glastonbury", city: null }],
  ["Radiohead 1997.06.28 Glastonbury", false, { artist: "Radiohead", date: "1997-06-28", venue: "Glastonbury", city: null }],
  ["Phish 1995-12-31 MSG.mkv", true, { artist: "Phish", date: "1995-12-31", venue: "MSG", city: null }],
  ["Wilco_2004_06_12_Chicago", false, { artist: "Wilco", date: "2004-06-12", venue: "Chicago", city: null }],
  ["Neil Young 1991/02/09 Cow Palace, San Francisco", false, { artist: "Neil Young", date: "1991-02-09", venue: "Cow Palace", city: "San Francisco" }],
  ["Pearl Jam - 2000 - Seattle", false, { artist: "Pearl Jam", date: "2000", venue: "Seattle", city: null }],
  ["Bjork - 1997-09 - Paris", false, { artist: "Bjork", date: "1997-09", venue: "Paris", city: null }],
  ["Loose Show 2001.mp3", true, { artist: "Loose Show", date: "2001", venue: null, city: null }],
  ["gd77-05-08.sbd.miller.flac16", false, { artist: null, date: "1977-05-08", venue: null, city: null }],
  ["ph09-06-07", false, { artist: null, date: "2009-06-07", venue: null, city: null }],
  ["untitled bootleg", false, { artist: null, date: null, venue: null, city: null }],
  ["track01.mp3", true, { artist: null, date: null, venue: null, city: null }],
]

for (const [input, isFile, expected] of cases) {
  test(`parseName: ${input}`, () => {
    assert.deepEqual(parseName(input, isFile), expected)
  })
}

test("parseName: an impossible full date is not accepted as a full date", () => {
  const result = parseName("Radiohead - 1997-02-30 - Nowhere")
  assert.notEqual(result.date, "1997-02-30")
})

test("parseName: blink-182 style numbers are not years", () => {
  assert.deepEqual(parseName("Blink-182 live"), { artist: null, date: null, venue: null, city: null })
})

// The owner's real library layout (HD Ext): "Artist - Title [Year]", dotted scene names, day-first dates.
const library: [string, boolean, ReturnType<typeof parseName>][] = [
  ["Metallica - Global Citizen Festival [2022] .mkv", true, { artist: "Metallica", date: "2022", venue: "Global Citizen Festival", city: null }],
  ["Bryan Adams - Live at the Royal Albert Hall [2024]", false, { artist: "Bryan Adams", date: "2024", venue: "Live at the Royal Albert Hall", city: null }],
  ["Bryan Adams - Live at BBC Radio 2 in the Park[ 2025] .mkv", true, { artist: "Bryan Adams", date: "2025", venue: "Live at BBC Radio 2 in the Park", city: null }],
  ["Metallica - 40th Anniversary Shows Night.2 - 19.12.2021 .mkv", true, { artist: "Metallica", date: "2021-12-19", venue: "40th Anniversary Shows Night.2", city: null }],
  ["Ringo Starr And His All-Starr Band - Live At The Greek Theater 2019 [2022] .mkv", true, { artist: "Ringo Starr And His All-Starr Band", date: "2019", venue: "Live At The Greek Theater", city: null }],
  ["Def Leppard - Rock in Rio, Rio de Janeiro, Brazil [2017].mkv", true, { artist: "Def Leppard", date: "2017", venue: "Rock in Rio, Rio de Janeiro, Brazil", city: null }],
  ["Koncert.Na.Grupa.Fondaciyata.2018.HDTV.1080p.x264-4PLAY.mkv", true, { artist: "Koncert Na Grupa Fondaciyata", date: "2018", venue: null, city: null }],
  ["Lili.Ivanova.s.Grand.LI.Orchestra.Zala.Arena.Armeets.2022.mkv", true, { artist: "Lili Ivanova s Grand LI Orchestra Zala Arena Armeets", date: "2022", venue: null, city: null }],
  ["Bryan Adams - Waking Up The Neighbours (Live At The Royal Albert Hall 2022) [2023]", false, { artist: "Bryan Adams", date: "2022", venue: "Waking Up The Neighbours (Live At The Royal Albert Hall)", city: null }],
  ["Show 12-19-2021", false, { artist: "Show", date: "2021-12-19", venue: null, city: null }],
]

for (const [input, isFile, expected] of library) {
  test(`parseName (library): ${input}`, () => {
    assert.deepEqual(parseName(input, isFile), expected)
  })
}

test("parseName: 'Artist - Title' without a date keeps artist and title", () => {
  assert.deepEqual(parseName("Roger Waters - In the Flesh.mkv", true), { artist: "Roger Waters", date: null, venue: "In the Flesh", city: null })
  assert.deepEqual(parseName("Eric Clapton & Steve Winwood - Live From Madison Square Garden (BDRip 2009)"), {
    artist: "Eric Clapton & Steve Winwood",
    date: null,
    venue: "Live From Madison Square Garden",
    city: null,
  })
})

test("parseName: US month-first date with single-digit month", () => {
  assert.equal(parseName("Live On Whitesnake TV, 8-14-2012").date, "2012-08-14")
  assert.equal(parseName("Show 5.6.2019").date, "2019-06-05") // ambiguous → day-first
})

test("disc markers", async () => {
  const { stripDiscMarker, discNumber } = await import("../../src/lib/parse/name.ts")
  assert.equal(stripDiscMarker("Live at Pompeii BD2"), "Live at Pompeii")
  assert.equal(stripDiscMarker("Pulse (Disc 1)"), "Pulse")
  assert.equal(stripDiscMarker("Live CD 2"), "Live")
  assert.equal(stripDiscMarker("Blu-ray 1"), "")
  assert.equal(stripDiscMarker("U2 Live"), "U2 Live")
  assert.equal(discNumber("Show DVD1"), 1)
  assert.equal(discNumber("Show"), null)
})
