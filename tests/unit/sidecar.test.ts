import { test } from "node:test"
import assert from "node:assert/strict"
import { parseNfo } from "../../src/lib/scan/nfo.ts"
import { recognize, type DirNode, type FileEntry } from "../../src/lib/scan/recognize.ts"
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { openDatabase } from "../../src/lib/db/connection.ts"
import { insertConcert } from "../../src/lib/db/concerts.ts"
import { insertSource } from "../../src/lib/db/sources.ts"
import { buildNfo, saveConcertSidecars, sidecarNames } from "../../src/lib/sidecar/write.ts"

test("Kodi <movie> NFO: title, year, premiered, plot, genre, tmdb uniqueid", () => {
  const nfo = parseNfo(`<?xml version="1.0" encoding="UTF-8"?>
<movie>
  <title>Rite Here Rite Now</title>
  <year>2024</year>
  <premiered>2024-06-20</premiered>
  <plot>Ghost &amp; friends &#8212; live at the Kia Forum.</plot>
  <genre>Music</genre>
  <uniqueid type="imdb">tt1</uniqueid>
  <uniqueid type="tmdb" default="true">1234567</uniqueid>
</movie>`)
  assert.deepEqual(nfo, {
    title: "Rite Here Rite Now",
    artist: null,
    date: "2024-06-20",
    plot: "Ghost & friends — live at the Kia Forum.",
    genre: "Music",
    tmdbId: "1234567",
  })
})

test("Jellyfin <musicvideo> NFO with artist and year only", () => {
  assert.deepEqual(parseNfo("<musicvideo><title>Live at Wembley</title><artist>Queen</artist><year>1986</year></musicvideo>"), {
    title: "Live at Wembley",
    artist: "Queen",
    date: "1986",
    plot: null,
    genre: null,
    tmdbId: null,
  })
})

test("scene-release NFOs and malformed files are ignored", () => {
  assert.equal(parseNfo("  ▄▄▄  CULTHD PRESENTS  ▄▄▄\nRelease: Led Zeppelin 1080p x264\n"), null)
  assert.equal(parseNfo("<movie><title>Unclosed"), null)
})

const f = (relPath: string): FileEntry => ({ name: relPath.split("/").pop()!, relPath, size: 1, mtimeMs: 0 })

test("single-file concerts pick up <name>.nfo and <name>-poster/-fanart sidecars", () => {
  const root: DirNode = {
    name: "",
    relPath: "",
    files: [],
    dirs: [
      {
        name: "Metallica",
        relPath: "Metallica",
        files: [
          f("Metallica/Metallica - Global Citizen Festival [2022].mkv"),
          f("Metallica/Metallica - Global Citizen Festival [2022].nfo"),
          f("Metallica/Metallica - Global Citizen Festival [2022]-poster.jpg"),
          f("Metallica/Metallica - Global Citizen Festival [2022]-fanart.jpg"),
          f("Metallica/Metallica - M72 [2023].mkv"),
        ],
        dirs: [],
      },
    ],
  }
  const [gcf, m72] = recognize(root)
  assert.equal(gcf.kind, "file")
  assert.deepEqual(gcf.nfoFiles.map((x) => x.name), ["Metallica - Global Citizen Festival [2022].nfo"])
  assert.deepEqual(gcf.imageFiles.map((x) => x.name).sort(), [
    "Metallica - Global Citizen Festival [2022]-fanart.jpg",
    "Metallica - Global Citizen Festival [2022]-poster.jpg",
  ])
  assert.deepEqual(m72.nfoFiles, [])
  assert.deepEqual(m72.imageFiles, [])
})

test("folder concerts pick up movie.nfo", () => {
  const root: DirNode = {
    name: "",
    relPath: "",
    files: [],
    dirs: [{ name: "Show 2001", relPath: "Show 2001", files: [f("Show 2001/a.mkv"), f("Show 2001/movie.nfo"), f("Show 2001/poster.jpg")], dirs: [] }],
  }
  const [show] = recognize(root)
  assert.deepEqual(show.nfoFiles.map((x) => x.name), ["movie.nfo"])
})


test("sidecar names follow Kodi/Jellyfin movie style", () => {
  assert.deepEqual(sidecarNames({ kind: "folder", rel_path: "Adele/Adele - One Night Only [2021]" }), {
    nfo: "Adele/Adele - One Night Only [2021]/movie.nfo",
    poster: "Adele/Adele - One Night Only [2021]/poster.jpg",
    fanart: "Adele/Adele - One Night Only [2021]/fanart.jpg",
    clearlogo: "Adele/Adele - One Night Only [2021]/clearlogo.png",
  })
  assert.equal(sidecarNames({ kind: "file", rel_path: "Ghost/Ghost - Rite Here Rite Now [2024] .mkv" }).poster, "Ghost/Ghost - Rite Here Rite Now [2024] -poster.jpg")
})

test("writer: NFO round-trips, never overwrites foreign files, replaces only its own unchanged files", async () => {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), "cv-sidecar-")))
  process.env.CONCERT_VAULT_DATA_DIR = path.join(root, "data")
  const lib = path.join(root, "lib")
  mkdirSync(path.join(lib, "Show 2001"), { recursive: true })
  writeFileSync(path.join(lib, "Show 2001", "a.mkv"), "media")
  const db = openDatabase(path.join(root, "data", "t.db"))
  const sourceId = insertSource(db, { path: lib, name: "Lib" })
  const id = insertConcert(db, {
    source_id: sourceId, rel_path: "Show 2001", kind: "folder", scanned_artist: "Wilco", scanned_date: "2001-06-12",
    scanned_venue: "Chicago", scanned_city: null, format: "MKV", media_type: "video", total_bytes: 5, duration_seconds: null, quality: null,
  })

  const first = await saveConcertSidecars(db, id)
  assert.ok(Array.isArray(first))
  assert.equal(first.find((o) => o.kind === "nfo")?.result, "written")
  const nfoPath = path.join(lib, "Show 2001", "movie.nfo")
  assert.deepEqual(parseNfo(readFileSync(nfoPath, "utf8")), { title: "Chicago", artist: "Wilco", date: "2001-06-12", plot: null, genre: "Concert", tmdbId: null })
  assert.equal(readFileSync(path.join(lib, "Show 2001", "a.mkv"), "utf8"), "media") // media untouched

  // The owner edits the NFO → Concert Vault must not overwrite it.
  writeFileSync(nfoPath, "<movie><title>Mine</title></movie>")
  const second = await saveConcertSidecars(db, id)
  assert.ok(Array.isArray(second))
  assert.equal(second.find((o) => o.kind === "nfo")?.result, "skipped-not-ours")
  assert.equal(readFileSync(nfoPath, "utf8"), "<movie><title>Mine</title></movie>")
})

test("a re-sync leaves unchanged image sidecars alone without re-encoding them; a new poster is written", async () => {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), "cv-sidecar-fast-")))
  process.env.CONCERT_VAULT_DATA_DIR = path.join(root, "data")
  const lib = path.join(root, "lib")
  mkdirSync(path.join(lib, "Show 2002"), { recursive: true })
  writeFileSync(path.join(lib, "Show 2002", "a.mkv"), "media")
  const db = openDatabase(path.join(root, "data", "t.db"))
  const sourceId = insertSource(db, { path: lib, name: "Lib" })
  const id = insertConcert(db, {
    source_id: sourceId, rel_path: "Show 2002", kind: "folder", scanned_artist: "Wilco", scanned_date: "2002-06-12",
    scanned_venue: "Chicago", scanned_city: null, format: "MKV", media_type: "video", total_bytes: 5, duration_seconds: null, quality: null,
  })
  const { default: sharp } = await import("sharp")
  const { processImage } = await import("../../src/lib/artwork/process.ts")
  const { upsertConcertArtwork } = await import("../../src/lib/artwork/repo.ts")
  const poster = async (color: string) => {
    const artId = "6a000000-0000-4000-8000-000000000001"
    const image = await sharp({ create: { width: 400, height: 600, channels: 3, background: color } }).jpeg().toBuffer()
    upsertConcertArtwork(db, { id: artId, concertId: id, origin: "video_frame", role: "poster", sourceRef: "Show 2002/a.mkv", sourceSize: 5, sourceMtime: "x", rank: 0 }, await processImage(image, "poster", artId))
  }
  const posterResult = async () => {
    const out = await saveConcertSidecars(db, id)
    assert.ok(Array.isArray(out))
    return out.find((o) => o.kind === "poster")?.result
  }
  const posterFile = path.join(lib, "Show 2002", "poster.jpg")

  await poster("#335577")
  assert.equal(await posterResult(), "written")
  const written = readFileSync(posterFile)
  assert.equal(await posterResult(), "unchanged")
  assert.deepEqual(readFileSync(posterFile), written)

  // A new image in the cache (a later mtime) is encoded and written again.
  await new Promise((r) => setTimeout(r, 20))
  await poster("#aa2211")
  assert.equal(await posterResult(), "written")
  assert.notDeepEqual(readFileSync(posterFile), written)

  // The owner replaces the poster with their own (another size): it's left alone.
  writeFileSync(posterFile, "my own poster")
  assert.equal(await posterResult(), "skipped-not-ours")
  assert.equal(readFileSync(posterFile, "utf8"), "my own poster")
})

test("NFO builder escapes XML and groups the band as a set", () => {
  const nfo = buildNfo(
    { title: "Rock & Roll <Live>", plot: null, match_provider: "tmdb", match_id: "42", rel_path: "x", artist_override: null, scanned_artist: "AC/DC", date_override: null, scanned_date: "1991", venue_override: null, scanned_venue: null, city_override: null, scanned_city: null } as never,
    "Hard Rock",
  )
  assert.match(nfo, /<title>Rock &amp; Roll &lt;Live&gt;<\/title>/)
  assert.match(nfo, /<set>\s*<name>AC\/DC<\/name>\s*<\/set>/)
  assert.match(nfo, /<uniqueid type="tmdb" default="true">42<\/uniqueid>/)
})

test("Save to folder writes named chapters as an OGM file and the setlist into the NFO plot", async () => {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), "cv-ch-")))
  process.env.CONCERT_VAULT_DATA_DIR = path.join(root, "data")
  const db = openDatabase(path.join(root, "data", "t.db"))
  const lib = path.join(root, "lib")
  mkdirSync(path.join(lib, "Tina"), { recursive: true })
  writeFileSync(path.join(lib, "Tina", "Tina Turner - At the BBC.mkv"), "media")
  const s = insertSource(db, { path: lib, name: "Lib" })
  const id = insertConcert(db, {
    source_id: s, rel_path: "Tina/Tina Turner - At the BBC.mkv", kind: "file", scanned_artist: "Tina Turner", scanned_date: "2021",
    scanned_venue: "At the BBC", scanned_city: null, format: "MKV", media_type: "video", total_bytes: 5, duration_seconds: null, quality: null,
  })
  db.prepare("UPDATE concert SET plot = 'Live at the BBC.' WHERE id = ?").run(id)
  const { replaceMediaFiles } = await import("../../src/lib/db/concerts.ts")
  const chapters = [
    { start: 0, end: 300, title: "The Best" },
    { start: 300, end: 610.25, title: "Nutbush City Limits" },
    { start: 610.25, end: 900, title: "Proud Mary" },
  ]
  replaceMediaFiles(db, id, [{ rel_path: "Tina/Tina Turner - At the BBC.mkv", format: "MKV", bytes: 5, duration_seconds: 900, quality: { ...(await import("../../src/lib/scan/quality.ts")).EMPTY_QUALITY, chapters } }])

  const out = await saveConcertSidecars(db, id)
  assert.ok(Array.isArray(out))
  assert.equal(out.find((o) => o.kind === "chapters")?.result, "written")
  assert.equal(
    readFileSync(path.join(lib, "Tina", "Tina Turner - At the BBC.chapters.txt"), "utf8"),
    "CHAPTER01=00:00:00.000\nCHAPTER01NAME=The Best\nCHAPTER02=00:05:00.000\nCHAPTER02NAME=Nutbush City Limits\nCHAPTER03=00:10:10.250\nCHAPTER03NAME=Proud Mary\n",
  )
  const nfoText = readFileSync(path.join(lib, "Tina", "Tina Turner - At the BBC.nfo"), "utf8")
  assert.match(nfoText, /Live at the BBC\.\n\nSetlist:\n1\. The Best \(0:00\)\n2\. Nutbush City Limits \(5:00\)/)
  assert.equal(parseNfo(nfoText)?.plot, "Live at the BBC.") // re-reading doesn't double the setlist into the plot
  assert.equal(readFileSync(path.join(lib, "Tina", "Tina Turner - At the BBC.mkv"), "utf8"), "media")
})
