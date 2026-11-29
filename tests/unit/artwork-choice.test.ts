import { test } from "node:test"
import assert from "node:assert/strict"
import { chooseArtwork, type ArtworkRef } from "../../src/lib/artwork/choose.ts"
import { backdropRank, posterRank } from "../../src/lib/scan/media-types.ts"

const C = "concert-1"
const art = (id: string, origin: ArtworkRef["origin"], role: ArtworkRef["role"], rank = 0, owner: "concert" | "artist" = "concert"): ArtworkRef => ({
  id,
  origin,
  role,
  rank,
  concert_id: owner === "concert" ? C : null,
  artist_key: owner === "artist" ? "radiohead" : null,
})

test("folder images are ranked poster > folder > cover > front > other", () => {
  const names = ["random.jpg", "front.jpg", "cover.png", "Folder.jpg", "poster.webp"]
  assert.deepEqual([...names].sort((a, b) => posterRank(a) - posterRank(b)), ["poster.webp", "Folder.jpg", "cover.png", "front.jpg", "random.jpg"])
  assert.equal(backdropRank("fanart.jpg"), 1)
  assert.equal(backdropRank("cover.jpg"), null)
})

test("precedence: the concert's own artwork (manual → folder → official → embedded → video frame) before the band's", () => {
  const all = [
    art("online", "online", "poster", 0, "artist"),
    art("amanual", "manual", "poster", 0, "artist"),
    art("frame", "video_frame", "poster"),
    art("embedded", "embedded", "poster"),
    art("folder2", "folder", "poster", 2),
    art("folder1", "folder", "poster", 1),
    art("manual", "manual", "poster"),
    art("official", "online", "poster"),
  ]
  const order: string[] = []
  let rows = all
  for (;;) {
    const pick = chooseArtwork(rows, "poster", null, C, "radiohead")
    if (!pick) break
    order.push(pick.id)
    rows = rows.filter((r) => r.id !== pick.id)
  }
  assert.deepEqual(order, ["manual", "folder1", "folder2", "official", "embedded", "frame", "amanual", "online"])
})

test("the owner's choice wins while it exists; a vanished choice falls back", () => {
  const rows = [art("folder", "folder", "poster"), art("frame", "video_frame", "poster")]
  assert.equal(chooseArtwork(rows, "poster", "frame", C, null)?.id, "frame")
  assert.equal(chooseArtwork(rows, "poster", "gone", C, null)?.id, "folder")
})

test("a choice must belong to the concert or its artist", () => {
  const foreign: ArtworkRef = { id: "x", origin: "folder", role: "poster", rank: 0, concert_id: "other", artist_key: null }
  assert.equal(chooseArtwork([foreign, art("mine", "folder", "poster")], "poster", "x", C, null)?.id, "mine")
})

test("backdrops fall back to the poster image; nothing at all → null (generated poster)", () => {
  assert.equal(chooseArtwork([art("p", "embedded", "poster")], "backdrop", null, C, null)?.id, "p")
  assert.equal(chooseArtwork([art("b", "video_frame", "backdrop"), art("p", "folder", "poster")], "backdrop", null, C, null)?.id, "b")
  assert.equal(chooseArtwork([], "poster", null, C, null), null)
})

import { mkdtempSync, writeFileSync, mkdirSync, existsSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

test("artist artwork rows use the id their cached files were written under; repair drops broken rows", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "cv-art-"))
  process.env.CONCERT_VAULT_DATA_DIR = root
  const { openDatabase } = await import("../../src/lib/db/connection.ts")
  const { upsertArtistArtwork } = await import("../../src/lib/artwork/repo.ts")
  const { repairArtworkCache } = await import("../../src/lib/artwork/repair.ts")
  const db = openDatabase(path.join(root, "t.db"))
  db.prepare("INSERT INTO artist_lookup (artist_key, id, display_name, state, query, pinned, looked_up_at) VALUES ('ghost', 'x', 'Ghost', 'matched', 'Ghost', 0, 'now')").run()
  const processed = { width: 1, height: 1, dominantColor: "#000000", placeholder: "data:," }
  const id = "11111111-1111-4111-8111-111111111111"
  assert.equal(upsertArtistArtwork(db, { artistKey: "ghost", origin: "online", role: "logo", sourceRef: "u", id }, processed), id)
  const row = db.prepare("SELECT id, cache_key FROM artwork").get() as { id: string; cache_key: string }
  assert.deepEqual({ ...row }, { id, cache_key: id })

  mkdirSync(path.join(root, "artwork"), { recursive: true })
  writeFileSync(path.join(root, "artwork", "22222222-2222-4222-8222-222222222222-sm.webp"), "orphan")
  const result = repairArtworkCache(db) // the logo row has no cached file → removed, lookup reset
  assert.deepEqual(result, { removedRows: 1, removedFiles: 1 })
  assert.equal((db.prepare("SELECT looked_up_at FROM artist_lookup").get() as { looked_up_at: string | null }).looked_up_at, null)
  assert.equal(existsSync(path.join(root, "artwork", "22222222-2222-4222-8222-222222222222-sm.webp")), false)
})
