import { test } from "node:test"
import assert from "node:assert/strict"
import { existsSync, mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import sharp from "sharp"

process.env.CONCERT_VAULT_DATA_DIR = mkdtempSync(path.join(tmpdir(), "cv-members-data-"))

const { openDatabase } = await import("../../src/lib/db/connection.ts")
const { cachePath, processImage } = await import("../../src/lib/artwork/process.ts")
const { getArtwork } = await import("../../src/lib/artwork/repo.ts")
const { repairArtworkCache } = await import("../../src/lib/artwork/repair.ts")
const { exportCatalogJson } = await import("../../src/lib/backup/export.ts")
const { importCatalog } = await import("../../src/lib/backup/import.ts")
const { membersFor, saveMembers, setMemberPhoto } = await import("../../src/lib/members/store.ts")
type IncomingMember = import("../../src/lib/members/store.ts").IncomingMember

const fresh = () => {
  const db = openDatabase(path.join(mkdtempSync(path.join(tmpdir(), "cv-members-")), "t.db"))
  db.prepare("INSERT INTO artist_lookup (artist_key, id, display_name, state, query, pinned) VALUES ('depeche mode','5e0f0000-0000-4000-8000-000000000017','Depeche Mode','matched','Depeche Mode',0)").run()
  return db
}

const member = (mbid: string, name: string, extra: Partial<IncomingMember> = {}): IncomingMember => ({
  musicbrainzId: mbid, name, roles: ["keyboard"], founder: false, spans: [{ begin: "1980", end: null, ended: false }], wikidataId: null, photoSource: null, ...extra,
})

const png = () => sharp({ create: { width: 300, height: 400, channels: 3, background: "#884422" } }).png().toBuffer()

async function withPhoto(db: ReturnType<typeof fresh>, id: string, source: string) {
  setMemberPhoto(db, id, await processImage(await png(), "portrait", id), source)
}

test("saving members: order, upsert keeps ids and photos, removed members go with their files", async () => {
  const db = fresh()
  const first = await saveMembers(db, "depeche mode", [
    member("mb-wilder", "Alan Wilder", { spans: [{ begin: "1982", end: "1995-06", ended: true }], photoSource: "Wilder.jpg" }),
    member("mb-gahan", "Dave Gahan", { founder: true, roles: ["lead vocals"], photoSource: "Gahan.jpg" }),
  ])
  assert.equal(first.length, 2)
  const before = membersFor(db, "depeche mode")
  assert.deepEqual(before.map((m) => m.name), ["Dave Gahan", "Alan Wilder"])
  const gahan = before[0]
  const wilder = before[1]
  await withPhoto(db, gahan.id, "Gahan.jpg")
  await withPhoto(db, wilder.id, "Wilder.jpg")

  // The member photo is served like artwork, and its cache key is its id (publish relies on it, M11).
  const row = getArtwork(db, gahan.id)
  assert.equal(row?.cache_key, gahan.id)
  assert.ok(existsSync(cachePath(gahan.id, "sm")))
  assert.ok(membersFor(db, "depeche mode")[0].photo)

  // Refresh: Gahan kept (same photo → nothing to download), Wilder gone.
  const again = await saveMembers(db, "depeche mode", [member("mb-gahan", "Dave Gahan", { founder: true, roles: ["lead vocals"], photoSource: "Gahan.jpg" })])
  assert.deepEqual(again, [])
  const after = membersFor(db, "depeche mode")
  assert.equal(after.length, 1)
  assert.equal(after[0].id, gahan.id)
  assert.ok(after[0].photo)
  assert.ok(!existsSync(cachePath(wilder.id, "sm")))

  // A new Commons file for the same member: the old photo is dropped and asked for again.
  const changed = await saveMembers(db, "depeche mode", [member("mb-gahan", "Dave Gahan", { founder: true, photoSource: "Gahan-2023.jpg" })])
  assert.deepEqual(changed, [{ id: gahan.id, photoSource: "Gahan-2023.jpg" }])
  assert.equal(membersFor(db, "depeche mode")[0].photo, null)
})

test("replace clears every member first (re-identify, FR-005)", async () => {
  const db = fresh()
  await saveMembers(db, "depeche mode", [member("mb-a", "A"), member("mb-b", "B")])
  const ids = membersFor(db, "depeche mode").map((m) => m.id)
  await saveMembers(db, "depeche mode", [member("mb-a", "A")], { replace: true })
  const now = membersFor(db, "depeche mode")
  assert.equal(now.length, 1)
  assert.ok(!ids.includes(now[0].id))
})

test("cache repair keeps member and show photos, and drops a member photo whose file is gone", async () => {
  const db = fresh()
  await saveMembers(db, "depeche mode", [member("mb-a", "A", { photoSource: "a.jpg" }), member("mb-b", "B", { photoSource: "b.jpg" })])
  const [a, b] = membersFor(db, "depeche mode")
  await withPhoto(db, a.id, "a.jpg")
  await withPhoto(db, b.id, "b.jpg")
  db.prepare("INSERT INTO show (id, name, created_at, updated_at) VALUES ('5e0f0000-0000-4000-8000-0000000000aa', 'Show', 'now', 'now')").run()
  const showArt = "5e0f0000-0000-4000-8000-0000000000ab"
  await processImage(await png(), "poster", showArt)
  db.prepare(`INSERT INTO show_artwork (id, show_id, origin, role, source_ref, cache_key, width, height, dominant_color, placeholder, created_at)
              VALUES (?, '5e0f0000-0000-4000-8000-0000000000aa', 'manual', 'poster', 'x', ?, 1, 1, '#000', 'data:,', 'now')`).run(showArt, showArt)
  db.prepare("UPDATE artist_lookup SET members_checked_at = 'now'").run()
  const { rm } = await import("node:fs/promises")
  await rm(cachePath(b.id, "sm"))

  repairArtworkCache(db)
  assert.ok(existsSync(cachePath(a.id, "sm")))
  assert.ok(existsSync(cachePath(showArt, "sm")))
  const [a2, b2] = membersFor(db, "depeche mode")
  assert.ok(a2.photo)
  assert.equal(b2.photo, null)
  assert.equal((db.prepare("SELECT members_checked_at AS v FROM artist_lookup").get() as { v: string | null }).v, null)
})

test("members survive a backup export → import", async () => {
  const db = fresh()
  await saveMembers(db, "depeche mode", [member("mb-a", "A", { founder: true })])
  const json = exportCatalogJson(db, "2026-12-25T10:00:00.000Z")
  const target = openDatabase(path.join(mkdtempSync(path.join(tmpdir(), "cv-members-imp-")), "t.db"))
  const result = importCatalog(target, json, { confirm: true, pathExists: () => true })
  assert.ok(result.ok)
  const back = membersFor(target, "depeche mode")
  assert.equal(back.length, 1)
  assert.equal(back[0].name, "A")
  assert.equal(back[0].founder, true)
})
