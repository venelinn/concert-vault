import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { openDatabase } from "../../src/lib/db/connection.ts"
import { getConcert, insertConcert, replaceMediaFiles } from "../../src/lib/db/concerts.ts"
import { joinCandidates, joinConcert, joinRules, joinedMembers, splitJoin } from "../../src/lib/db/joins.ts"
import { insertSource } from "../../src/lib/db/sources.ts"
import { naturalCompare } from "../../src/lib/play/vlc.ts"
import { foldJoins } from "../../src/lib/scan/joins.ts"
import { recognize, type DirNode } from "../../src/lib/scan/recognize.ts"
import { tvPlaylist } from "../../src/lib/tv/playlist.ts"

const NOW = "2026-01-01T00:00:00.000Z"
const file = (relPath: string) => ({ name: path.posix.basename(relPath), relPath, size: 1000, mtimeMs: 0 })
const W1 = "David Gilmour/David Gilmour - Live in Wroclaw.m4v"
const W2 = "David Gilmour/David Gilmour - Live in Wroclaw - Part 2.mp4"
const WO = "David Gilmour/David Gilmour - Wroclaw, Poland - June 2016 – with Orchestra.mkv"

// Three loose files with different dates in their names: rule 2 makes each a concert of its own.
const tree: DirNode = {
  name: "",
  relPath: "",
  files: [],
  dirs: [
    {
      name: "David Gilmour",
      relPath: "David Gilmour",
      files: [file(W1), file(W2), file(WO), file("David Gilmour/David Gilmour - Koko, London [2015].m4v")],
      dirs: [
        { name: "Circus BD1", relPath: "David Gilmour/Circus BD1", files: [file("David Gilmour/Circus BD1/t00.mkv"), file("David Gilmour/Circus BD1/poster.jpg")], dirs: [] },
        { name: "Circus BD2", relPath: "David Gilmour/Circus BD2", files: [file("David Gilmour/Circus BD2/t00.mkv"), file("David Gilmour/Circus BD2/t01.mkv"), file("David Gilmour/Circus BD2/poster.jpg")], dirs: [] },
      ],
    },
  ],
}

test("joined parts fold into the concert; joined extras become its extras", () => {
  const before = recognize(tree)
  assert.equal(before.length, 6)
  const out = foldJoins(before, [
    { concertRelPath: W1, memberRelPath: W2, role: "part" },
    { concertRelPath: W1, memberRelPath: WO, role: "part" },
    { concertRelPath: "David Gilmour/Circus BD1", memberRelPath: "David Gilmour/Circus BD2", role: "extra" },
  ])
  assert.equal(out.length, 3)
  const w = out.find((c) => c.relPath === W1)!
  assert.deepEqual(w.mediaFiles.map((f) => f.relPath), [W1, W2, WO])
  const bd = out.find((c) => c.relPath === "David Gilmour/Circus BD1")!
  assert.deepEqual(bd.mediaFiles.map((f) => f.relPath), ["David Gilmour/Circus BD1/t00.mkv"])
  assert.deepEqual(bd.extraFiles?.map((f) => f.relPath), ["David Gilmour/Circus BD2/t00.mkv", "David Gilmour/Circus BD2/t01.mkv"])
  // Only the concert's own pictures count.
  assert.deepEqual(bd.imageFiles.map((f) => f.relPath), ["David Gilmour/Circus BD1/poster.jpg"])
})

test("a join whose concert isn't there this time leaves the member as its own concert", () => {
  const out = foldJoins(recognize(tree), [{ concertRelPath: "David Gilmour/Renamed.m4v", memberRelPath: W2, role: "part" }])
  assert.equal(out.length, 6)
  assert.ok(out.some((c) => c.relPath === W2))
})

test("a show plays before its Part 2 (the extension doesn't decide)", () => {
  assert.ok(naturalCompare(W1, W2) < 0)
  assert.ok(naturalCompare("X/Part 2.mkv", "X/Part 10.mkv") < 0)
  const played = tvPlaylist([W2, WO, W1].map((rel_path) => ({ rel_path, bytes: 1 }))).map((f) => f.rel_path)
  assert.deepEqual(played, [W1, W2, WO])
})

function seed() {
  const db = openDatabase(path.join(mkdtempSync(path.join(tmpdir(), "cv-join-")), "t.db"))
  const src = insertSource(db, { path: "/hd", name: "HD" })
  const other = insertSource(db, { path: "/ext", name: "Ext" })
  const add = (source: string, rel: string, kind: "file" | "folder" = "file") => {
    const id = insertConcert(db, { source_id: source, rel_path: rel, kind, scanned_artist: "David Gilmour", scanned_date: "2016", scanned_venue: null, scanned_city: null, format: "MKV", media_type: "video", total_bytes: 1000, duration_seconds: 3600, quality: null, now: NOW })
    replaceMediaFiles(db, id, [{ rel_path: kind === "file" ? rel : `${rel}/t00.mkv`, format: "MKV", bytes: 1000, duration_seconds: 3600 }])
    return id
  }
  return { db, src, other, add }
}

test("joining moves the member's files (same ids), corrections, progress and lists, then removes it", () => {
  const { db, src, add } = seed()
  const main = add(src, W1)
  const part = add(src, W2)
  const partFile = (db.prepare("SELECT id FROM media_file WHERE concert_id = ?").get(part) as { id: string }).id
  db.prepare("UPDATE concert SET city_override = 'Wroclaw', match_provider = 'tmdb', match_id = '421912', match_pinned = 1, notes = 'second half' WHERE id = ?").run(part)
  db.prepare("INSERT INTO playback_progress (concert_id, media_file_id, position_seconds, played_seconds, updated_at) VALUES (?, ?, 120, 3720, ?)").run(part, partFile, NOW)
  db.prepare("INSERT INTO watchlist_entry (concert_id, added_at) VALUES (?, ?)").run(part, NOW)
  db.prepare("INSERT INTO watchlist_entry (concert_id, added_at) VALUES (?, ?)").run(main, NOW)

  assert.deepEqual(joinCandidates(db, main).map((c) => c.id), [part])
  assert.equal(joinConcert(db, main, part, "part"), null)

  assert.equal(getConcert(db, part), undefined)
  const c = getConcert(db, main)!
  assert.equal(c.city_override, "Wroclaw")
  assert.equal(c.match_id, "421912")
  assert.equal(c.match_pinned, 1)
  assert.equal(c.notes, "second half")
  const files = db.prepare("SELECT id, rel_path FROM media_file WHERE concert_id = ? ORDER BY rel_path").all(main) as { id: string; rel_path: string }[]
  assert.deepEqual(files.map((f) => f.rel_path).sort(), [W1, W2].sort())
  assert.ok(files.some((f) => f.id === partFile))
  assert.equal((db.prepare("SELECT media_file_id AS f FROM playback_progress WHERE concert_id = ?").get(main) as { f: string }).f, partFile)
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM watchlist_entry").get() as { n: number }).n, 1)
  assert.deepEqual(joinRules(db, src).map((r) => ({ ...r })), [{ concertRelPath: W1, memberRelPath: W2, role: "part" }])
  assert.deepEqual(joinedMembers(db, main).map((r) => ({ ...r })), [{ relPath: W2, kind: "file", role: "part" }])
})

test("what was joined into the member follows it into the concert", () => {
  const { db, src, add } = seed()
  const a = add(src, W1)
  const b = add(src, W2)
  const o = add(src, WO)
  assert.equal(joinConcert(db, b, o, "part"), null)
  assert.equal(joinConcert(db, a, b, "part"), null)
  assert.deepEqual(joinRules(db, src).map((r) => [r.concertRelPath, r.memberRelPath]).sort(), [[W1, W2], [W1, WO]].sort())
})

test("refused across sources, or with itself", () => {
  const { db, src, other, add } = seed()
  const a = add(src, W1)
  const b = add(other, W2)
  assert.equal(joinConcert(db, a, b, "part"), "notSameSource")
  assert.equal(joinConcert(db, a, a, "part"), "sameConcert")
  assert.ok(getConcert(db, b))
})

test("splitting removes the rule and the member's files from the concert", () => {
  const { db, src, add } = seed()
  const a = add(src, "David Gilmour/Circus BD1", "folder")
  const b = add(src, "David Gilmour/Circus BD2", "folder")
  assert.equal(joinConcert(db, a, b, "part"), null)
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM media_file WHERE concert_id = ?").get(a) as { n: number }).n, 2)
  assert.deepEqual({ ...splitJoin(db, a, "David Gilmour/Circus BD2") }, { relPath: "David Gilmour/Circus BD2", kind: "folder", role: "part" })
  assert.deepEqual(joinRules(db, src), [])
  assert.deepEqual((db.prepare("SELECT rel_path FROM media_file WHERE concert_id = ?").all(a) as { rel_path: string }[]).map((r) => r.rel_path), ["David Gilmour/Circus BD1/t00.mkv"])
})

test("a pinned poster the concert already has (same film) is reused, not moved", () => {
  const { db, src, add } = seed()
  const a = add(src, W1)
  const b = add(src, W2)
  const art = (concert: string, id: string) =>
    db.prepare(
      `INSERT INTO artwork (id, concert_id, origin, role, source_ref, cache_key, width, height, dominant_color, placeholder, rank, created_at)
       VALUES (?, ?, 'online', 'poster', 'tmdb:421912', ?, 10, 15, '#000', '', 0, ?)`,
    ).run(id, concert, id, NOW)
  art(a, "art-a")
  art(b, "art-b")
  db.prepare("UPDATE concert SET poster_artwork_id = 'art-b' WHERE id = ?").run(b)
  assert.equal(joinConcert(db, a, b, "part"), null)
  assert.equal(getConcert(db, a)!.poster_artwork_id, "art-a")
})

test("an extra keeps its own match and pictures out of the concert", () => {
  const { db, src, add } = seed()
  const a = add(src, "Early Years/6.1_OBFUSC.ATION_1972.mkv")
  const b = add(src, "Early Years/6.2_OBFUSC.ATION_1972_Live_At_Pompei.mkv")
  db.prepare("UPDATE concert SET match_provider = 'tmdb', match_id = '25771', match_pinned = 1, venue_override = 'Pompeii' WHERE id = ?").run(b)
  db.prepare("INSERT INTO playback_progress (concert_id, position_seconds, played_seconds, updated_at) VALUES (?, 60, 60, ?)").run(b, NOW)
  assert.equal(joinConcert(db, a, b, "extra"), null)
  const c = getConcert(db, a)!
  assert.equal(c.match_id, null)
  assert.equal(c.venue_override, null)
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM playback_progress").get() as { n: number }).n, 0)
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM media_file WHERE concert_id = ?").get(a) as { n: number }).n, 1)
})

test("refreshing a folder leaves out a sub-folder that is a concert of its own, and keeps extras as extras", async () => {
  const { candidateFor } = await import("../../src/lib/fix/local.ts")
  const { mkdirSync, writeFileSync } = await import("node:fs")
  const root = mkdtempSync(path.join(tmpdir(), "cv-cand-"))
  const show = path.join(root, "Dokken - Live from the Sun")
  for (const d of ["Unplugged", "Extras"]) mkdirSync(path.join(show, d), { recursive: true })
  for (const f of ["Live from the Sun.m4v", "poster.jpg", "Unplugged/Walk Away.mp4", "Unplugged/poster.jpg", "Extras/Interview.mp4"]) writeFileSync(path.join(show, f), "x")
  const c = await candidateFor(root, { rel_path: "Dokken - Live from the Sun", kind: "folder" } as Parameters<typeof candidateFor>[1])
  assert.deepEqual(c!.mediaFiles.map((f) => f.relPath), ["Dokken - Live from the Sun/Live from the Sun.m4v"])
  assert.deepEqual(c!.extraFiles?.map((f) => f.relPath), ["Dokken - Live from the Sun/Extras/Interview.mp4"])
  assert.deepEqual(c!.imageFiles.map((f) => f.relPath), ["Dokken - Live from the Sun/poster.jpg"])
})
