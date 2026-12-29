import { test } from "node:test"
import assert from "node:assert/strict"
import { bandMembers, limitRow, lineupFor, ROW_LIMIT, sortMembers, yearsText, type Span } from "../../src/lib/members/lineup.ts"

type M = { name: string; founder: boolean; spans: Span[] }
const span = (begin: string | null, end: string | null = null, ended = end !== null): Span => ({ begin, end, ended })

// Depeche Mode as MusicBrainz has it (spec 017 research M1).
const clarke: M = { name: "Vince Clarke", founder: true, spans: [span("1980", "1981")] }
const fletcher: M = { name: "Andrew Fletcher", founder: true, spans: [span("1980", "2022-05-26")] }
const gahan: M = { name: "Dave Gahan", founder: true, spans: [span("1980")] }
const gore: M = { name: "Martin L. Gore", founder: true, spans: [span("1980")] }
const wilder: M = { name: "Alan Wilder", founder: false, spans: [span("1982", "1995-06")] }
const dm = [wilder, gore, clarke, gahan, fletcher]
const names = (r: ReturnType<typeof lineupFor<M>>) => (r.kind === "none" ? [] : r.members.map((m) => m.name))

test("lineup on a concert date: Wilder in 1985, not in 2023", () => {
  const r1985 = lineupFor(dm, "1985")
  assert.equal(r1985.kind, "lineup")
  assert.deepEqual(names(r1985).sort(), ["Alan Wilder", "Andrew Fletcher", "Dave Gahan", "Martin L. Gore"])
  assert.deepEqual(names(lineupFor(dm, "2023-06-10")).sort(), ["Dave Gahan", "Martin L. Gore"])
})

test("Fletcher is in for 2022-05 and out for 2023; Clarke only in 1980–1981", () => {
  assert.ok(names(lineupFor(dm, "2022-05")).includes("Andrew Fletcher"))
  assert.ok(!names(lineupFor(dm, "2023")).includes("Andrew Fletcher"))
  assert.ok(names(lineupFor(dm, "1981-03-01")).includes("Vince Clarke"))
  assert.ok(!names(lineupFor(dm, "1982")).includes("Vince Clarke"))
})

test("a member who rejoined is in during both spans and out between them", () => {
  const back: M = { name: "Back Again", founder: false, spans: [span("1980", "1995"), span("2005")] }
  assert.deepEqual(names(lineupFor([back, gahan], "1990")).sort(), ["Back Again", "Dave Gahan"])
  assert.deepEqual(names(lineupFor([back, gahan], "2000")), ["Dave Gahan"])
  assert.deepEqual(names(lineupFor([back, gahan], "2010-01-01")).sort(), ["Back Again", "Dave Gahan"])
})

test("partial dates are generous at the edges", () => {
  // A 1995 concert against a span ending 1995-06: in (the concert may have been before June).
  assert.ok(names(lineupFor(dm, "1995")).includes("Alan Wilder"))
  assert.ok(names(lineupFor(dm, "1995-06")).includes("Alan Wilder"))
  assert.ok(!names(lineupFor(dm, "1995-07-01")).includes("Alan Wilder"))
  // Joined 1982: a concert on 1982-01-01 counts.
  assert.ok(names(lineupFor(dm, "1982-01-01")).includes("Alan Wilder"))
})

test("no concert date → the current members", () => {
  const r = lineupFor(dm, null)
  assert.equal(r.kind, "current")
  assert.deepEqual(names(r).sort(), ["Dave Gahan", "Martin L. Gore"])
})

test("no member has a dated span → the current members", () => {
  const undated: M[] = [{ name: "A", founder: false, spans: [span(null)] }, { name: "B", founder: false, spans: [span(null, null, true)] }]
  const r = lineupFor(undated, "1990")
  assert.equal(r.kind, "current")
  assert.deepEqual(names(r), ["A"])
})

test("a split band with no date, or a date nobody matches, shows nothing", () => {
  const split: M[] = [clarke, wilder]
  assert.equal(lineupFor(split, null).kind, "none")
  assert.equal(lineupFor(dm, "1970").kind, "none")
  assert.equal(lineupFor([], "1990").kind, "none")
})

test("order: founders, then earliest begin, then name", () => {
  const late: M = { name: "Peter Gordeno", founder: false, spans: [span("1998")] }
  assert.deepEqual(sortMembers([late, wilder, gore, gahan]).map((m) => m.name), ["Dave Gahan", "Martin L. Gore", "Alan Wilder", "Peter Gordeno"])
})

test("band page: current members first, then former with years", () => {
  const { current, former } = bandMembers(dm)
  assert.deepEqual(current.map((m) => m.name), ["Dave Gahan", "Martin L. Gore"])
  assert.deepEqual(former.map((m) => m.name), ["Andrew Fletcher", "Vince Clarke", "Alan Wilder"])
})

test("years text", () => {
  assert.equal(yearsText(wilder.spans), "1982–1995")
  assert.equal(yearsText([span("1980", "1995"), span("2005")]), "1980–1995, 2005–")
  assert.equal(yearsText([span(null, "1990")]), "?–1990")
  assert.equal(yearsText([span("1980", null, true)]), "1980–?")
})

test("rows show at most 12, then and N more", () => {
  const many = Array.from({ length: 15 }, (_, i) => i)
  assert.equal(ROW_LIMIT, 12)
  assert.deepEqual(limitRow(many), { list: many.slice(0, 12), more: 3 })
  assert.deepEqual(limitRow([1, 2]), { list: [1, 2], more: 0 })
})

test("initials and a stable tone for the initials circle", async () => {
  const { initialsOf, toneOf } = await import("../../src/lib/members/lineup.ts")
  assert.equal(initialsOf("Dave Gahan"), "DG")
  assert.equal(initialsOf("Martin L. Gore"), "MG")
  assert.equal(initialsOf("Slash"), "S")
  assert.equal(initialsOf("Ólafur Arnalds"), "ÓA")
  assert.equal(toneOf("Dave Gahan"), toneOf("Dave Gahan"))
  assert.ok(toneOf("Dave Gahan") >= 1 && toneOf("Dave Gahan") <= 6)
})
