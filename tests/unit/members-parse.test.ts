import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { commonsThumbUrl, parseMembers, parsePortraits, portraitsQuery } from "../../src/lib/members/parse.ts"

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`../fixtures/members/${name}`, import.meta.url), "utf8"))

test("MusicBrainz members of Depeche Mode: only members of this band, founders, roles, spans", () => {
  const { person, members } = parseMembers(fixture("depeche-mode-mb.json"))
  assert.equal(person, false)
  const byName = new Map(members.map((m) => [m.name, m]))
  assert.deepEqual([...byName.keys()].sort(), ["Alan Wilder", "Andrew Fletcher", "Dave Gahan", "Martin L. Gore", "Vince Clarke"])
  const gahan = byName.get("Dave Gahan")!
  assert.equal(gahan.founder, true)
  assert.ok(gahan.roles.includes("lead vocals"))
  assert.ok(!gahan.roles.includes("original"))
  assert.deepEqual(gahan.spans, [{ begin: "1980", end: null, ended: false }])
  const wilder = byName.get("Alan Wilder")!
  assert.equal(wilder.founder, false)
  assert.deepEqual(wilder.spans, [{ begin: "1982", end: "1995-06", ended: true }])
  assert.deepEqual(wilder.roles, ["keyboard", "drums"])
})

test("a person (solo artist) has no members, even with member-of relations of their own", () => {
  const solo = fixture("solo-person-mb.json")
  assert.equal(solo.type, "Person")
  assert.deepEqual(parseMembers(solo), { person: true, members: [] })
})

test("spans of a member who came back are merged and in order", () => {
  const rel = (begin: string, end: string | null) => ({ type: "member of band", direction: "backward", begin, end, ended: end !== null, attributes: ["guitar"], artist: { id: "x", name: "X" } })
  const { members } = parseMembers({ type: "Group", relations: [rel("2005", null), rel("1980", "1995")] })
  assert.equal(members.length, 1)
  assert.deepEqual(members[0].spans.map((s) => s.begin), ["1980", "2005"])
  assert.deepEqual(members[0].roles, ["guitar"])
})

test("Wikidata portraits: MBID → item and decoded Commons file name", () => {
  const map = parsePortraits(fixture("depeche-mode-sparql.json"))
  const gahan = map.get("d547b148-cf1f-421b-9464-ce7411ba44b8")
  assert.equal(gahan?.wikidataId, "Q488994")
  assert.equal(gahan?.file, "Dave Gahan Oct 4 2022 (1) (cropped).jpg")
})

test("the thumbnail URL is https with a standard width", () => {
  assert.equal(
    commonsThumbUrl("Dave Gahan Oct 4 2022 (1) (cropped).jpg"),
    "https://commons.wikimedia.org/wiki/Special:FilePath/Dave%20Gahan%20Oct%204%202022%20(1)%20(cropped).jpg?width=500",
  )
})

test("the SPARQL query only carries MusicBrainz ids", () => {
  const q = portraitsQuery(["d547b148-cf1f-421b-9464-ce7411ba44b8", "bad\" } evil"])
  assert.ok(q.includes('"d547b148-cf1f-421b-9464-ce7411ba44b8"'))
  assert.ok(!q.includes("evil"))
})

test("a group listed as a member is left out (members are people)", () => {
  const rel = (id: string, name: string, type: string) => ({ type: "member of band", direction: "backward", begin: "1998", end: null, ended: false, attributes: [], artist: { id, name, type } })
  const { members } = parseMembers({ type: "Group", relations: [rel("a", "Paul Rodgers", "Person"), rel("b", "Paul Rodgers and Company", "Group")] })
  assert.deepEqual(members.map((m) => m.name), ["Paul Rodgers"])
})
