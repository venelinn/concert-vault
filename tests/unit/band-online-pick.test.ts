import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { addArtistOnlineImage, replaceArtistOnlineSet } from "../../src/lib/artwork/repo.ts"
import { openDatabase } from "../../src/lib/db/connection.ts"

const p = (w: number) => ({ width: w, height: Math.round((w * 9) / 16), fit: "crop" as const, dominantColor: "#000000", placeholder: `p${w}` })
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`

test("a fanart.tv image picked in Band images is stored once and survives the next online fetch", () => {
  const db = openDatabase(path.join(mkdtempSync(path.join(tmpdir(), "cv-band-pick-")), "t.db"))
  db.prepare("INSERT INTO artist_lookup (artist_key, id, display_name, state, pinned, query) VALUES ('rw', 'l1', 'Robbie Williams', 'matched', 0, 'Robbie Williams')").run()
  // The fetched set: two backgrounds.
  replaceArtistOnlineSet(db, "rw", "backdrop", [
    { sourceRef: "https://assets.fanart.tv/a.jpg", id: id(1), processed: p(1920) },
    { sourceRef: "https://assets.fanart.tv/b.jpg", id: id(2), processed: p(1920) },
  ])
  // You pick a third one; picking it again reuses the same row.
  const picked = addArtistOnlineImage(db, { artistKey: "rw", role: "backdrop", sourceRef: "https://assets.fanart.tv/c.jpg", id: id(3) }, p(1920))
  assert.equal(addArtistOnlineImage(db, { artistKey: "rw", role: "backdrop", sourceRef: "https://assets.fanart.tv/c.jpg", id: id(9) }, p(1920)), picked)
  db.prepare("UPDATE artist_lookup SET backdrop_artwork_id = ? WHERE artist_key = 'rw'").run(picked)
  const rank = (db.prepare("SELECT rank FROM artwork WHERE id = ?").get(picked) as { rank: number }).rank
  assert.equal(rank, 2)

  // The next fetch lists only "a": "b" goes, the picked "c" stays.
  const dropped = replaceArtistOnlineSet(db, "rw", "backdrop", [{ sourceRef: "https://assets.fanart.tv/a.jpg", id: id(1), processed: p(1920) }])
  assert.deepEqual(dropped.map((d) => d.id), [id(2)])
  const left = (db.prepare("SELECT id FROM artwork WHERE artist_key = 'rw' ORDER BY id").all() as { id: string }[]).map((r) => r.id)
  assert.deepEqual(left, [id(1), id(3)])
})
