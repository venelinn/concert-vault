import { test } from "node:test"
import assert from "node:assert/strict"
import { suggestArtist, suggestType } from "../../src/lib/fix/suggest.ts"
import { bandNameVariants, isVarious, parsePerformers, VARIOUS_ARTISTS } from "../../src/lib/various.ts"
import { effectiveTitle } from "../../src/lib/db/concerts.ts"

const bands = new Map([
  ["def leppard", "Def Leppard"],
  ["eric clapton", "Eric Clapton"],
  ["queen", "Queen"],
  ["metallica", "Metallica"],
  ["whitesnake", "Whitesnake"],
  ["pink floyd", "Pink Floyd"],
])
const artistFor = (artist: string, relPath: string, title: string | null = null) => suggestArtist({ artist, title, relPath, bands })?.value ?? null

test("suggestArtist: events become Various Artists, from the artist text only", () => {
  assert.equal(artistFor("Taylor Hawkins Tribute Concert", "Taylor Hawkins Tribute Concert [2022]"), VARIOUS_ARTISTS)
  assert.equal(artistFor("Sonisphere", "Sonisphere 2009.mkv"), VARIOUS_ARTISTS)
  assert.equal(artistFor("The 2019 Rock and Roll Hall of Fame", "x.mkv"), VARIOUS_ARTISTS)
  // A band's set at a festival keeps its band.
  assert.equal(artistFor("Slash ft. Myles Kennedy & the Conspirators", "Rock am Ring [2019]/Slash - Rock am Ring.mkv", "Rock am Ring, Nürburg"), null)
  assert.equal(artistFor("Various Artists", "Sonisphere 2009.mkv"), null)
})

test("suggestArtist: a folder that holds other bands too names none of them", () => {
  const withToto = new Map([...bands, ["toto", "TOTO"], ["steve lukather", "Steve Lukather"]])
  const folderBands = new Map([["TOTO", new Set(["toto", "steve lukather"])], ["Def Leppard", new Set(["def leppard"])]])
  const pick = (artist: string, relPath: string) => suggestArtist({ artist, title: null, relPath, bands: withToto, folderBands })?.value ?? null
  assert.equal(pick("Steve Lukater Larry Carlton", "TOTO/Steve Lukater Larry Carlton"), null)
  assert.equal(pick("Hits Vegas Live at the Planet Hollywood", "Def Leppard/Hits Vegas Live at the Planet Hollywood"), "Def Leppard")
})

test("suggestArtist: the band from the title, the folder or a 'Band-Show' name", () => {
  assert.equal(artistFor("Sonisphere", "Sonisphere 2010", "Metallica: Live at Sonisphere"), "Metallica")
  assert.equal(artistFor("Hits Vegas Live at the Planet Hollywood", "Def Leppard/Hits Vegas Live at the Planet Hollywood"), "Def Leppard")
  assert.equal(artistFor("Live On Whitesnake TV", "Whitesnake/Whitesnake - Forevermore [2025]/Live On Whitesnake TV, 8-14-2012"), "Whitesnake")
  assert.equal(artistFor("Queen-Hungarian.Rhapsody-Live.In.Budapest", "Queen-Hungarian.Rhapsody.mkv"), "Queen")
  assert.equal(artistFor("Damn Yankees-Uprising Live", "Damn Yankees-Uprising Live 1992.m4v"), "Damn Yankees")
  // A hyphen inside a name, and tribute bands in their idol's folder, are left alone.
  assert.equal(artistFor("Slavi Trifonov & Ku-Ku Band", "Slavi Trifonov & Ku-Ku Band - Concert.mp4"), null)
  assert.equal(artistFor("Echoes", "Pink Floyd/Echoes - Live From The Dark Side (A Tribute To Pink Floyd) 2018.mkv", "Echoes - A Tribute To Pink Floyd"), null)
})

test("bandNameVariants: and/& and ft./featuring, never the first name alone", () => {
  assert.deepEqual(bandNameVariants("Heaven and Hell"), ["Heaven and Hell", "Heaven & Hell"])
  assert.ok(bandNameVariants("Tony Bennett & Lady Gaga").includes("Tony Bennett and Lady Gaga"))
  assert.ok(bandNameVariants("Slash ft. Myles Kennedy & the Conspirators").includes("Slash featuring Myles Kennedy and the Conspirators"))
  // Never the frontman alone: that's another artist.
  assert.ok(!bandNameVariants("Slash ft. Myles Kennedy & the Conspirators").includes("Slash"))
  assert.ok(!bandNameVariants("Ringo Starr And His All-Starr Band").includes("Ringo Starr"))
  assert.deepEqual(bandNameVariants("Queen"), ["Queen"])
})

test("performers: cleaned, de-duplicated; Various Artists recognised", () => {
  assert.deepEqual(parsePerformers(["Foo Fighters", " foo  fighters ", "", "Queen"]), ["Foo Fighters", "Queen"])
  assert.deepEqual(parsePerformers('["Queen"]'), ["Queen"])
  assert.deepEqual(parsePerformers("not json"), [])
  assert.ok(isVarious("various artists"))
  assert.ok(!isVarious("Queen"))
})

test("suggestType: documentaries and movies, not concerts that come with a documentary", () => {
  const typeOf = (title: string | null, plot: string | null, relPath = "x.mkv") => suggestType({ title, plot, relPath })?.value ?? null
  assert.equal(typeOf("Pink Floyd: Momentary Lapses - The True Story of Pink Floyd", null), "film")
  assert.equal(typeOf(null, "This exhilarating rock 'n' roll road movie follows The Rolling Stones on their 2016 tour, climaxing with their historic concert in Havana."), "film")
  assert.equal(typeOf(null, "A documentary that follows Madonna on her 2004 Re-Invention World Tour."), "film")
  assert.equal(typeOf(null, "The BluRay/DVD/CD release also features a documentary that takes fans through Extreme's story."), null)
  assert.equal(typeOf(null, "It was a unique concert DVD & TV documentary shot from fans' perspective."), null)
  // A documentary among a release's numbered extras (Delain, Live At Paradiso).
  assert.equal(typeOf(null, "Delain 10th Anniversary Show and Live  1. Intro (The Monarch)  2. Hands of Gold  3. Suckerpunch  Bonus  1. We Are the Others – A Decade of Delain documentary  2. Suckerpunch (video)"), null)
  assert.equal(typeOf("Live at Wembley", "Recorded live at Wembley Stadium in 1986."), null)
})

test("effectiveTitle: the owner's Venue / show correction wins over the stored title", () => {
  assert.equal(effectiveTitle({ title: "Queen-Hungarian.Rhapsody-Live.In.Budapest", venue_override: "Hungarian Rhapsody (Live In Budapest)" }), "Hungarian Rhapsody (Live In Budapest)")
  assert.equal(effectiveTitle({ title: "Pulse", venue_override: null }), "Pulse")
  // Cleared on purpose ("") or blank: the stored title stays.
  assert.equal(effectiveTitle({ title: "Pulse", venue_override: "" }), "Pulse")
  assert.equal(effectiveTitle({ title: null, venue_override: "  " }), null)
})

test("a band's biography that reads like one person's is recognised", async () => {
  const { readsLikePersonBio } = await import("../../src/lib/online/providers.ts")
  assert.ok(readsLikePersonBio("Myles R. Kennedy (born November 27, 1969) is an American singer, songwriter, and guitarist."))
  assert.ok(!readsLikePersonBio("Slash featuring Myles Kennedy and the Conspirators is an American hard rock band formed in 2010."))
})
