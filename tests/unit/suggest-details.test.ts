import assert from "node:assert/strict"
import { test } from "node:test"
import { findDate, findVenue, suggestDetails } from "../../src/lib/fix/suggest.ts"

const NOW = 2026
const date = (text: string) => findDate(text, NOW)?.value ?? null

test("dates in names and titles", () => {
  assert.equal(date("Eric Clapton 17-06-97 Legends"), "1997-06-17") // day first: 17 > 12
  assert.equal(date("Katy Perry - MTV Unplugged - 07-22-09"), "2009-07-22") // month first: 22 > 12
  assert.equal(date("Concert at Arena Armeec 25.04.15"), "2015-04-25")
  assert.equal(date("Live On Whitesnake TV, 8-14-2012"), "2012-08-14")
  assert.equal(date("Live at Ritz '88"), "1988")
  assert.equal(date("Eric Clapton & Steve Winwood (BDRip 2009)"), "2009")
  assert.equal(date("03-04-05 bootleg"), "2005") // both sides ≤ 12 with dashes: only the year is sure
  assert.equal(date("Live 8 Full Concert"), null)
  assert.equal(date("Show 2031"), null) // in the future
})

test("dates in descriptions", () => {
  assert.equal(date("recorded live at the Hammersmith Apollo in London, England on October 25th 2005."), "2005-10-25")
  assert.equal(date("performed at London's Royal Albert Hall on May 4, 2004."), "2004-05-04")
  assert.equal(date("at the Metropolis in Montreal, Canada on December 12th of 2010."), "2010-12-12")
  assert.equal(date("recorded at the historic Vienna Opera House July 2012"), "2012-07")
})

test("description sentences about a release or an album don't count", () => {
  const s = suggestDetails({ names: [], title: null, plot: "Wish You Were Here, released in September 1975, was the follow up album. A documentary.", date: null, venue: null, city: null }, NOW)
  assert.deepEqual(s, [])
  const recorded = suggestDetails({ names: [], title: null, plot: "The entire album recorded live at the Hammersmith Apollo in London on October 25th 2005.", date: null, venue: null, city: null }, NOW)
  assert.equal(recorded.find((x) => x.field === "date")?.value, "2005-10-25")
})

test("venues", () => {
  assert.deepEqual(findVenue("recorded live at the Hammersmith Apollo in London"), { venue: "Hammersmith Apollo", city: "London", evidence: "live at the Hammersmith Apollo in London" })
  assert.equal(findVenue("performed at London's Royal Albert Hall on May 4")?.venue, "Royal Albert Hall")
  assert.equal(findVenue("performed at London's Royal Albert Hall on May 4")?.city, "London")
  assert.equal(findVenue("the second night live at Wells Fargo Center, Philadelphia, PA")?.city, "Philadelphia")
  assert.equal(findVenue("Palace Theatre, Melbourne", true)?.venue, "Palace Theatre")
  assert.equal(findVenue("Live at Paradiso", true)?.venue, "Paradiso")
  assert.equal(findVenue("Live at Montreux"), null) // descriptions need a venue word
  assert.equal(findVenue("Live at Montreux", true)?.venue, "Montreux")
  assert.equal(findVenue("live from London's Taylor Hawkins Tribute Concert"), null)
})

test("only missing fields are suggested; the most precise date wins", () => {
  const s = suggestDetails({ names: ["Pearl Jam 2016.mkv"], title: "Pearl Jam: Philadelphia 2016", plot: "Pearl Jam play the second of two nights live at Wells Fargo Center, Philadelphia, PA, USA on April 29th 2016.", date: null, venue: null, city: null }, NOW)
  assert.deepEqual(s.map((x) => [x.field, x.value, x.source]), [
    ["date", "2016-04-29", "plot"],
    ["venue", "Wells Fargo Center", "plot"],
    ["city", "Philadelphia", "plot"],
  ])
  assert.deepEqual(suggestDetails({ names: ["x 2016"], title: null, plot: null, date: "2016", venue: "Somewhere", city: null }, NOW), [])
})

const city = (input: Partial<Parameters<typeof suggestDetails>[0]>) =>
  suggestDetails({ names: [], title: null, plot: null, date: "2010", venue: null, city: null, ...input }, NOW).find((s) => s.field === "city")

test("a city is suggested even when the venue is set (it often holds the show's title)", () => {
  assert.deepEqual(city({ venue: "Adele: Live at the Royal Albert Hall", title: "Adele: Live at the Royal Albert Hall" }), {
    field: "city", value: "London", source: "title", evidence: "Royal Albert Hall", known: true,
  })
  assert.equal(city({ venue: "Dire Straits: Live In Basel", title: "Dire Straits: Live In Basel" })?.value, "Basel")
  assert.equal(city({ venue: "Palace Theatre, Melbourne", title: "Palace Theatre, Melbourne" })?.value, "Melbourne")
  assert.equal(city({ venue: "Live", title: "Live", city: "Paris" }), undefined) // already has one
})

test("the show's own name wins over the file name, so the right edition is picked", () => {
  assert.equal(city({ title: "Rihanna: Live at Rock In Rio Madrid", names: ["Rock in Rio 2010.mkv"] })?.value, "Madrid")
  assert.equal(city({ title: "Roger Waters: This Is Not a Drill - Live from Prague", names: ["Roger Waters O2 Arena.mkv"] })?.value, "Prague")
})

test("cities are cleaned: whole names, districts become cities, no countries or festivals named after a city", () => {
  assert.equal(city({ plot: "The final show at New York's Madison Square Garden was filmed." })?.value, "New York")
  assert.equal(city({ plot: "Recorded live at the Ritz in Manhattan." })?.value, "New York")
  assert.equal(city({ title: "Live at Vina Del Mar, Chile" })?.value, "Vina Del Mar") // the town, not the country
  assert.equal(city({ title: "Metallica - Quebec Magnetic" }), undefined) // "Artist - Title", not "City - Region"
  assert.equal(city({ title: "The Greatest Night in Pop" }), undefined)
  assert.equal(city({ plot: "The film premiered at the Toronto International Film Festival." }), undefined)
})

test("a description gives a city only when its show sentences agree on one", () => {
  assert.equal(city({ plot: "Recorded live in Berlin in 2009. The show was filmed over two nights." })?.value, "Berlin")
  assert.equal(city({ plot: "Filmed live in London. Further shows were recorded at Wacken and in Tokyo." }), undefined)
})

test("more ways a city is named: City, Country · Live in an unknown town · the London Palladium · a description about an album", () => {
  assert.equal(city({ title: "Live At The Bang Your Head Festival [Balingen, Germany]" })?.value, "Balingen")
  assert.equal(city({ title: "A Million Miles Away - Live Yokohama -Japan" })?.value, "Yokohama")
  assert.equal(city({ title: "KAABOO, Del Mar, CA" })?.value, "Del Mar")
  assert.equal(city({ title: "Live in Costa Mesa" })?.value, "Costa Mesa")
  assert.equal(city({ title: "Memories in Rock Live In Germany" }), undefined)
  assert.equal(city({ plot: "Robbie Williams takes over the London Palladium for an evening of swing classics." })?.value, "London")
  assert.equal(city({ plot: "The performance was originally recorded at the London Hippodrome." })?.value, "London")
  assert.equal(city({ plot: "Filmed during the Los Angeles shows, the film captures the tour." })?.value, "Los Angeles")
  assert.equal(city({ plot: "Megadeth celebrate the 20th anniversary of their album by performing it at the Fox Theater in Pomona, CA." })?.value, "Pomona")
  // A description of the wrong film doesn't say where a show was.
  assert.equal(city({ plot: "Two elderly ex-soldiers undertake a vigilante campaign on the streets of Tel Aviv." }), undefined)
})

test("one short video without chapters is suggested as a clip", async () => {
  const { suggestClip } = await import("../../src/lib/fix/suggest.ts")
  assert.deepEqual(suggestClip({ video: true, files: 1, chaptered: 0, seconds: 242 }), { field: "type", value: "clip", source: "length", evidence: "4:02" })
  assert.equal(suggestClip({ video: true, files: 1, chaptered: 0, seconds: 24 * 60 }), null) // too long to guess
  assert.equal(suggestClip({ video: true, files: 1, chaptered: 1, seconds: 242 }), null) // has chapters
  assert.equal(suggestClip({ video: true, files: 3, chaptered: 0, seconds: 242 }), null) // several files
  assert.equal(suggestClip({ video: false, files: 1, chaptered: 0, seconds: 242 }), null) // audio
})
