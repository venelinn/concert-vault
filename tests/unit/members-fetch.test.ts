import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import sharp from "sharp"

process.env.CONCERT_VAULT_DATA_DIR = mkdtempSync(path.join(tmpdir(), "cv-members-fetch-"))

const { getDb } = await import("../../src/lib/db/connection.ts")
const { OfflineDisabledError } = await import("../../src/lib/online/http.ts")
const { fetchMembers, retryMissingPhotos } = await import("../../src/lib/members/fetch.ts")
const { membersFor } = await import("../../src/lib/members/store.ts")

const fixture = (name: string) => readFileSync(new URL(`../fixtures/members/${name}`, import.meta.url), "utf8")
const DM = "8538e728-ca0b-4321-b7e5-cff6565dd4c0"
const db = getDb()
db.prepare("INSERT INTO artist_lookup (artist_key, id, display_name, state, query, pinned, musicbrainz_id) VALUES ('depeche mode','5e0f0000-0000-4000-8000-000000000117','Depeche Mode','matched','Depeche Mode',0,?)").run(DM)
const online = (on: boolean) =>
  db.prepare("INSERT INTO setting (key, value, updated_at) VALUES ('online_artwork', ?, 'now') ON CONFLICT (key) DO UPDATE SET value = excluded.value").run(JSON.stringify(on))
const checkedAt = () => (db.prepare("SELECT members_checked_at AS v FROM artist_lookup WHERE artist_key = 'depeche mode'").get() as { v: string | null }).v
const reset = () => db.prepare("UPDATE artist_lookup SET members_checked_at = NULL").run()

const photo = await sharp({ create: { width: 300, height: 400, channels: 3, background: "#335577" } }).jpeg().toBuffer()
const calls: string[] = []
type Mode = { musicbrainz: "ok" | "fail"; photos: "ok" | "fail" }
let mode: Mode = { musicbrainz: "ok", photos: "ok" }
globalThis.fetch = (async (input: string | URL | Request) => {
  const url = String(input instanceof Request ? input.url : input)
  calls.push(url)
  const json = (body: string) => new Response(body, { status: 200, headers: { "content-type": "application/json" } })
  if (url.startsWith("https://musicbrainz.org/")) return mode.musicbrainz === "ok" ? json(fixture("depeche-mode-mb.json")) : new Response("busy", { status: 503 })
  if (url.startsWith("https://query.wikidata.org/")) return json(fixture("depeche-mode-sparql.json"))
  if (url.startsWith("https://commons.wikimedia.org/")) return mode.photos === "ok" ? new Response(photo, { status: 200, headers: { "content-type": "image/jpeg" } }) : new Response("no", { status: 404 })
  return new Response("unexpected", { status: 500 })
}) as typeof fetch

test("lookups off: nothing is fetched", async () => {
  online(false)
  calls.length = 0
  await assert.rejects(fetchMembers(db, "depeche mode", DM), OfflineDisabledError)
  assert.equal(calls.length, 0)
  online(true)
})

test("a failed MusicBrainz lookup leaves the band due", async () => {
  reset()
  mode = { musicbrainz: "fail", photos: "ok" }
  assert.equal(await fetchMembers(db, "depeche mode", DM), "failed")
  assert.equal(checkedAt(), null)
  assert.equal(membersFor(db, "depeche mode").length, 0)
})

test("failed photos keep the members (initials) and mark the band checked", async () => {
  reset()
  mode = { musicbrainz: "ok", photos: "fail" }
  assert.equal(await fetchMembers(db, "depeche mode", DM), "saved")
  assert.ok(checkedAt())
  const members = membersFor(db, "depeche mode")
  assert.equal(members.length, 5)
  assert.ok(members.every((m) => m.photo === null))
  // The next fetch tries the photos again without asking MusicBrainz (they were throttled, say).
  mode = { musicbrainz: "ok", photos: "ok" }
  calls.length = 0
  assert.ok((await retryMissingPhotos(db, "depeche mode")) > 0)
  assert.ok(!calls.some((u) => u.startsWith("https://musicbrainz.org/")))
  assert.ok(membersFor(db, "depeche mode").some((m) => m.photo))
})

test("a full fetch stores members with photos; a refetch keeps ids and downloads nothing", async () => {
  mode = { musicbrainz: "ok", photos: "ok" }
  await fetchMembers(db, "depeche mode", DM)
  const first = membersFor(db, "depeche mode")
  assert.ok(first.every((m) => m.photo))
  calls.length = 0
  await fetchMembers(db, "depeche mode", DM)
  assert.deepEqual(membersFor(db, "depeche mode").map((m) => m.id), first.map((m) => m.id))
  assert.ok(!calls.some((u) => u.startsWith("https://commons.wikimedia.org/")))
})

test("re-identify replaces the members", async () => {
  const before = membersFor(db, "depeche mode").map((m) => m.id)
  await fetchMembers(db, "depeche mode", DM, { replace: true })
  const after = membersFor(db, "depeche mode").map((m) => m.id)
  assert.equal(after.length, before.length)
  assert.ok(after.every((id) => !before.includes(id)))
})

test("requests carry only MusicBrainz ids, Wikidata queries of ids, and Commons file names (SC-005)", () => {
  const allowed = [
    /^https:\/\/musicbrainz\.org\/ws\/2\/artist\/[0-9a-f-]{36}\?inc=artist-rels&fmt=json$/,
    /^https:\/\/query\.wikidata\.org\/sparql\?format=json&query=/,
    /^https:\/\/commons\.wikimedia\.org\/wiki\/Special:FilePath\/[^?]+\?width=500$/,
  ]
  assert.ok(calls.length > 0)
  for (const url of calls) assert.ok(allowed.some((re) => re.test(url)), url)
  for (const url of calls.filter((u) => u.includes("query.wikidata.org"))) {
    const query = decodeURIComponent(new URL(url).searchParams.get("query") ?? "")
    assert.ok(!/depeche/i.test(query))
  }
})
