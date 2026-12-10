import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { byGrade, currentCheck, gradeBackdrop, measureGray, type BackdropCandidate } from "../../src/lib/artwork/backdrop-grade.ts"
import { versionOf } from "../../src/lib/artwork/repo.ts"
import { openDatabase } from "../../src/lib/db/connection.ts"
import { insertConcert } from "../../src/lib/db/concerts.ts"
import { catalogQuery } from "../../src/lib/db/queries.ts"
import { insertSource } from "../../src/lib/db/sources.ts"
import { parseCatalogState } from "../../src/lib/search/url-state.ts"
import { backdropReport } from "../../src/lib/stats/backdrops.ts"

const hd: BackdropCandidate = { role: "backdrop", origin: "online", width: 1920, height: 1080, fit: "crop", check: null }
const check = { v: "x", sharpness: 500, brightness: 60, bars: false }

test("a Full HD backdrop is good; unmeasured images are graded by size and kind only", () => {
  assert.deepEqual(gradeBackdrop(hd), { grade: "good", reasons: [] })
  assert.deepEqual(gradeBackdrop({ ...hd, check }), { grade: "good", reasons: [] })
})

test("soft: smaller than Full HD, a video frame, or blurry", () => {
  assert.deepEqual(gradeBackdrop({ ...hd, width: 1280, height: 720 }), { grade: "soft", reasons: ["medium"] })
  assert.deepEqual(gradeBackdrop({ ...hd, origin: "video_frame" }), { grade: "soft", reasons: ["frame"] })
  assert.deepEqual(gradeBackdrop({ ...hd, check: { ...check, sharpness: 20 } }), { grade: "soft", reasons: ["blurry"] })
})

test("poor: missing, a poster or a cover on blur, tiny, nearly black, or side bars", () => {
  assert.deepEqual(gradeBackdrop(null), { grade: "none", reasons: ["missing"] })
  assert.equal(gradeBackdrop({ ...hd, role: "poster", width: 1000, height: 1500 }).grade, "poor")
  assert.deepEqual(gradeBackdrop({ ...hd, fit: "fill" }).reasons, ["fill"])
  assert.deepEqual(gradeBackdrop({ ...hd, width: 720, height: 576 }), { grade: "poor", reasons: ["small"] })
  assert.deepEqual(gradeBackdrop({ ...hd, check: { ...check, brightness: 1 } }).reasons, ["dark"])
  assert.deepEqual(gradeBackdrop({ ...hd, check: { ...check, bars: true } }).reasons, ["bars"])
  // Worst reasons first, and a small frame is poor (not soft).
  assert.deepEqual(gradeBackdrop({ ...hd, origin: "video_frame", width: 640, height: 360 }), { grade: "poor", reasons: ["small", "frame"] })
})

test("a measurement counts only for the image version it was taken on", () => {
  assert.equal(currentCheck(JSON.stringify(check), "x")?.sharpness, 500)
  assert.equal(currentCheck(JSON.stringify(check), "y"), null)
  assert.equal(currentCheck("not json", "x"), null)
  assert.equal(currentCheck(null, "x"), null)
})

test("byGrade sorts best first and keeps the order within a grade", () => {
  const list = [{ grade: "poor" as const, n: 1 }, { grade: "good" as const, n: 2 }, { grade: "soft" as const, n: 3 }, { grade: "good" as const, n: 4 }]
  assert.deepEqual([...list].sort(byGrade).map((x) => x.n), [2, 4, 3, 1])
})

function picture(w: number, h: number, pixel: (x: number, y: number) => number): Uint8Array {
  const out = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = pixel(x, y)
  return out
}

test("measureGray: flat is not sharp, detail is, black is dark, side bars are found", () => {
  const flat = measureGray(picture(160, 90, () => 120), 160, 90)
  assert.equal(flat.sharpness, 0)
  assert.equal(flat.brightness, 120)
  assert.equal(flat.bars, false)
  const detailed = measureGray(picture(160, 90, (x, y) => ((x + y) % 2 ? 200 : 60)), 160, 90)
  assert.ok(detailed.sharpness > 1000)
  assert.equal(measureGray(picture(160, 90, () => 0), 160, 90).brightness, 0)
  // A 4:3 picture in a 16:9 frame: 20 px of black each side. The bars don't make it look soft.
  const boxed = measureGray(picture(160, 90, (x, y) => (x < 20 || x >= 140 ? 0 : (x + y) % 2 ? 200 : 60)), 160, 90)
  assert.equal(boxed.bars, true)
  assert.ok(boxed.sharpness >= detailed.sharpness * 0.9)
})

function seed() {
  const db = openDatabase(path.join(mkdtempSync(path.join(tmpdir(), "cv-backdrops-")), "t.db"))
  const src = insertSource(db, { path: "/a", name: "A" })
  let n = 0
  const add = (artist: string) =>
    insertConcert(db, {
      source_id: src, rel_path: `c${++n}`, kind: "folder", scanned_artist: artist, scanned_date: `199${n}-01-01`, scanned_venue: `Venue ${n}`, scanned_city: null,
      format: "MKV", media_type: "video", total_bytes: 1, duration_seconds: 3600, quality: null,
    })
  let a = 0
  const art = (owner: { concertId?: string; artistKey?: string }, role: string, origin: string, width: number, height: number, extra: { check?: object; kept?: boolean } = {}) => {
    const id = `00000000-0000-4000-8000-${String(++a).padStart(12, "0")}`
    const placeholder = `p${a}`
    db.prepare(
      `INSERT INTO artwork (id, concert_id, artist_key, origin, role, source_ref, cache_key, width, height, dominant_color, placeholder, rank, created_at, fit, backdrop_check, kept_backdrop)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '#000000', ?, 0, '2026-01-01', 'crop', ?, ?)`,
    ).run(id, owner.concertId ?? null, owner.artistKey ?? null, origin, role, `ref${a}`, id, width, height, placeholder, extra.check ? JSON.stringify({ ...extra.check, v: versionOf(placeholder) }) : null, extra.kept ? 1 : 0)
    return id
  }
  return { db, add, art }
}

test("backdropReport grades each concert's backdrop and builds the queue by band and image", () => {
  const { db, add, art } = seed()
  const good = add("Pink Floyd")
  const ownSmall = add("Pink Floyd")
  const bandSoft1 = add("Pink Floyd")
  const bandSoft2 = add("Pink Floyd")
  const keptOne = add("Queen")
  const nothing = add("Queen")
  catalogQuery(db, parseCatalogState({})) // derives artist keys
  const key = (db.prepare("SELECT artist_key FROM concert WHERE id = ?").get(good) as { artist_key: string }).artist_key
  db.prepare("INSERT INTO artist_lookup (artist_key, id, display_name, state, pinned, query) VALUES (?, 'l1', 'Pink Floyd', 'matched', 0, 'Pink Floyd')").run(key)

  art({ concertId: good }, "backdrop", "folder", 3840, 2160, { check: { sharpness: 400, brightness: 40, bars: false } })
  const small = art({ concertId: ownSmall }, "backdrop", "folder", 1280, 720, { check: { sharpness: 20, brightness: 50, bars: true } })
  // The band's online backdrop is soft (and shared by the two concerts without their own).
  const bandBackdrop = art({ artistKey: key }, "backdrop", "online", 1280, 720)
  const keptArt = art({ concertId: keptOne }, "backdrop", "video_frame", 1920, 1080, { kept: true })

  const r = backdropReport(db, new Map([[key, { name: "Pink Floyd", slug: "pink-floyd" }]]))
  assert.equal(r.total, 6)
  assert.deepEqual(r.counts, { good: 2, soft: 2, poor: 1, none: 1 })
  assert.equal(r.kept, 1)
  assert.equal(r.toFix, 4)
  assert.equal(r.ambient, 1)
  assert.equal(r.inUse.length, 4)
  for (const id of [small, bandBackdrop, keptArt]) assert.ok(r.inUse.includes(id))

  const floyd = r.bands.find((b) => b.artistKey === key)!
  assert.equal(floyd.name, "Pink Floyd")
  assert.deepEqual(floyd.items.map((i) => [i.owner, i.grade, i.concerts.length]), [["concert", "poor", 1], ["band", "soft", 2], ["concert", "good", 1]])
  assert.deepEqual(floyd.counts, { good: 1, soft: 2, poor: 1, none: 0 })
  assert.deepEqual(floyd.items[0].reasons, ["bars", "blurry", "medium"])
  assert.deepEqual(new Set(floyd.items[1].concerts.map((c) => c.id)), new Set([bandSoft1, bandSoft2]))
  assert.equal(floyd.bandBackdrop, null) // no good band backdrop to offer

  const queen = r.bands.find((b) => b.artistKey !== key)!
  assert.deepEqual(queen.items.map((i) => [i.owner, i.grade, i.kept, i.concerts[0].id]), [[null, "none", false, nothing], ["concert", "good", true, keptOne]])

  // A good band backdrop is offered for every listed concert that doesn't show it yet.
  const hdBand = art({ artistKey: key }, "backdrop", "manual", 1920, 1080)
  const again = backdropReport(db).bands.find((b) => b.artistKey === key)
  // Your own band backdrop now wins over the online one for the two concerts without their own.
  assert.deepEqual(again?.items.filter((i) => i.grade !== "good").map((i) => i.owner), ["concert"])
  assert.equal(again?.bandBackdrop?.id, hdBand)
  assert.deepEqual(again?.retarget, [ownSmall])
})

test("Featured tonight only picks a concert whose shown backdrop is good, then soft", async () => {
  const { featuredConcertId } = await import("../../src/lib/shelves/home.ts")
  const { db, add, art } = seed()
  const good = add("Muse")
  const dark = add("Muse")
  const kept = add("Muse")
  const small = add("Muse")
  const ok = { sharpness: 400, brightness: 50, bars: false }
  art({ concertId: good }, "backdrop", "online", 1920, 1080, { check: ok })
  art({ concertId: dark }, "backdrop", "folder", 1920, 1080, { check: { ...ok, brightness: 1 } })
  art({ concertId: kept }, "backdrop", "folder", 640, 360, { kept: true })
  art({ concertId: small }, "backdrop", "folder", 1000, 560)
  // Every day of a month: always the good one.
  for (let d = 1; d <= 28; d++) assert.equal(featuredConcertId(db, new Date(Date.UTC(2026, 11, d))), good)

  // No good backdrop left: a soft one (1280–1900 wide) comes next, never a poor or kept one.
  db.prepare("DELETE FROM artwork WHERE concert_id = ?").run(good)
  const soft = add("Muse")
  art({ concertId: soft }, "backdrop", "folder", 1280, 720, { check: ok })
  for (let d = 1; d <= 28; d++) assert.equal(featuredConcertId(db, new Date(Date.UTC(2026, 11, d))), soft)
})
