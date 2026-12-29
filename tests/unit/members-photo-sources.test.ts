// More member photos (spec 017 M15, M16): Wikipedia's lead photo when Wikidata has none, and the owner's
// own uploads and removals, which fetches never undo.
import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import sharp from "sharp"

process.env.CONCERT_VAULT_DATA_DIR = mkdtempSync(path.join(tmpdir(), "cv-member-photos-"))

const { downloadFile, fileNamesMember, isOwnerChoice, parsePageImages, parseSitelinks, photoOrigin } = await import("../../src/lib/members/parse.ts")
const { openDatabase } = await import("../../src/lib/db/connection.ts")
const { processImage } = await import("../../src/lib/artwork/process.ts")
const store = await import("../../src/lib/members/store.ts")
type IncomingMember = import("../../src/lib/members/store.ts").IncomingMember

test("photo sources: origin, what to download, the owner's choices", () => {
  assert.equal(photoOrigin("Gahan.jpg"), "commons")
  assert.equal(photoOrigin("wikipedia:Jeff_Porcaro_1986.jpg"), "wikipedia")
  assert.equal(photoOrigin("wikipedia:"), null)
  assert.equal(photoOrigin("manual"), "manual")
  assert.equal(photoOrigin("none"), "removed")
  assert.equal(photoOrigin(null), null)
  assert.equal(downloadFile("wikipedia:Ian_Kirkham.jpg"), "Ian_Kirkham.jpg")
  assert.equal(downloadFile("Gahan.jpg"), "Gahan.jpg")
  for (const s of ["wikipedia:", "manual", "none", null]) assert.equal(downloadFile(s), null)
  assert.ok(isOwnerChoice("manual") && isOwnerChoice("none") && !isOwnerChoice("Gahan.jpg"))
})

test("a Wikipedia lead photo counts only when its file names the member", () => {
  assert.ok(fileNamesMember("Jeff Porcaro", "Jeff_Porcaro_Toto_Fahrenheit_World_Tour_1986.jpg"))
  assert.ok(fileNamesMember("Jean-Michel Byron", "Jean-michel-byron.jpg"))
  assert.ok(fileNamesMember("Ulrich “Uli” Kusch", "Uli_Kusch_2014.jpg"))
  assert.ok(fileNamesMember("Thunderstick", "Thunderstick.png"))
  assert.ok(fileNamesMember("Ipe Ivandić", "Ipe_Ivandic_1978.jpg"))
  // The article about one member shows the band's singer.
  assert.ok(!fileNamesMember("Jeff Jones", "Tom_Cochrane_(2332254351)_(cropped).jpg"))
  // A band photo whose name only contains the surname.
  assert.ok(!fileNamesMember("Jeremy Guns", "LAGuns_full_band_2023_3_(cropped).jpg"))
  assert.ok(fileNamesMember("Chris DeGarmo", "Chris_DeGarmo_with_Queensrÿche_in_1992_(cropped).png"))
  assert.ok(fileNamesMember("Melvyn Gale", "Melvyn_Gale-ELO.jpg"))
})

test("Wikipedia answers: English article first; titles followed through normalising and redirects", () => {
  const links = parseSitelinks(
    { entities: { Q1: { sitelinks: { dewiki: { title: "A (Musiker)" }, enwiki: { title: "A (musician)" }, commonswiki: { title: "Category:A" }, frwiki: { title: "A" }, itwiki: { title: "A" } } }, Q2: { sitelinks: {} } } },
    ["Q1", "Q2"],
  )
  assert.deepEqual(links.get("Q1")?.[0], ["en", "A (musician)"])
  assert.equal(links.get("Q1")?.length, 3)
  assert.ok(!links.has("Q2"))
  const images = parsePageImages(
    {
      query: {
        normalized: [{ from: "chester_Thompson", to: "Chester thompson" }],
        redirects: [{ from: "Chester thompson", to: "Chester Thompson" }],
        pages: { "1": { title: "Chester Thompson", pageimage: "Chester_Thompson_(2923561437).jpg" }, "2": { title: "Nobody" } },
      },
    },
    ["chester_Thompson", "Nobody"],
  )
  assert.equal(images.get("chester_Thompson"), "Chester_Thompson_(2923561437).jpg")
  assert.equal(images.get("Nobody"), null)
})

const fresh = () => {
  const db = openDatabase(path.join(mkdtempSync(path.join(tmpdir(), "cv-member-photos-db-")), "t.db"))
  db.prepare("INSERT INTO artist_lookup (artist_key, id, display_name, state, query, pinned) VALUES ('toto','5e0f0000-0000-4000-8000-000000000027','Toto','matched','Toto',0)").run()
  return db
}
const member = (mbid: string, name: string, extra: Partial<IncomingMember> = {}): IncomingMember => ({
  musicbrainzId: mbid, name, roles: ["drums"], founder: false, spans: [{ begin: "1977", end: null, ended: false }], wikidataId: "Q1", photoSource: null, ...extra,
})
const image = () => sharp({ create: { width: 300, height: 400, channels: 3, background: "#225588" } }).png().toBuffer()

test("a refetch keeps the owner's upload, the owner's removal and a Wikipedia photo", async () => {
  const db = fresh()
  const list = [member("mb-a", "Jeff Porcaro"), member("mb-b", "David Paich"), member("mb-c", "Steve Lukather"), member("mb-d", "Bobby Kimball")]
  await store.saveMembers(db, "toto", list)
  const byName = (n: string) => store.membersFor(db, "toto").find((m) => m.name === n)!
  const [a, b, c, d] = ["Jeff Porcaro", "David Paich", "Steve Lukather", "Bobby Kimball"].map(byName)
  store.setMemberPhoto(db, a.id, await processImage(await image(), "portrait", a.id), "wikipedia:Jeff_Porcaro_1986.jpg")
  store.setManualPhoto(db, b.id, await processImage(await image(), "portrait", b.id))
  await store.removeMemberPhoto(db, c.id)
  store.setPhotoSource(db, d.id, "wikipedia:")

  // Wikidata now offers Commons files for all four.
  const wanted = await store.saveMembers(db, "toto", list.map((m) => ({ ...m, photoSource: m.name === "Jeff Porcaro" ? null : `${m.name}.jpg` })))
  const after = new Map(store.membersFor(db, "toto").map((m) => [m.name, m]))
  assert.equal(after.get("Jeff Porcaro")?.photoOrigin, "wikipedia")
  assert.ok(after.get("Jeff Porcaro")?.photo)
  assert.equal(after.get("David Paich")?.photoOrigin, "manual")
  assert.ok(after.get("David Paich")?.photo)
  assert.equal(after.get("Steve Lukather")?.photoOrigin, "removed")
  assert.equal(after.get("Steve Lukather")?.photo, null)
  // Bobby Kimball had no Wikipedia photo; Wikidata's portrait is now wanted.
  assert.deepEqual(wanted.map((w) => w.photoSource), ["Bobby Kimball.jpg"])

  // Neither the owner's choices nor the "asked Wikipedia" mark count as missing photos.
  store.setPhotoSource(db, d.id, "wikipedia:")
  assert.deepEqual(store.missingPhotos(db, "toto"), [])
  assert.deepEqual(store.wikipediaCandidates(db, "toto").map((m) => m.name), [])
  assert.deepEqual(store.wikipediaCandidates(db, "toto", true).map((m) => m.name), ["Bobby Kimball"])

  // Undoing the owner's choice: looked up online again.
  await store.resetMemberPhoto(db, c.id)
  assert.equal(store.membersFor(db, "toto").find((m) => m.id === c.id)?.photoOrigin, null)
  assert.ok(store.bandsMissingPhotos(db).includes("toto"))
})
