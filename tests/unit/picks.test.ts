import { test } from "node:test"
import assert from "node:assert/strict"
import { addPick, formatSize, MAX_PICKS, parsePicks, removePick, serializePicks, totalBytes, type Pick } from "../../src/lib/picks/picks.ts"
import { formFields, formSkeleton, listText, validate } from "../../src/lib/picks/message.ts"

const p = (id: string, bytes = 1e9): Pick => ({ id, title: `Band — Show ${id}`, bytes, added: "2026-12-02T20:00:00Z" })

test("add puts the newest first, ignores duplicates and stops at the limit", () => {
  let list = addPick([], p("a"))
  list = addPick(list, p("b"))
  assert.deepEqual(list.map((x) => x.id), ["b", "a"])
  assert.equal(addPick(list, p("a")), list)
  let full: Pick[] = []
  for (let i = 0; i < MAX_PICKS + 5; i++) full = addPick(full, p(String(i)))
  assert.equal(full.length, MAX_PICKS)
  assert.deepEqual(removePick(list, "b").map((x) => x.id), ["a"])
})

test("stored list round-trips; broken or unknown data reads as empty", () => {
  const list = [p("a"), p("b", 0)]
  assert.deepEqual(parsePicks(serializePicks(list)), list)
  for (const raw of [null, "", "{", "[]", '{"v":2,"picks":[]}', '{"v":1,"picks":"x"}']) assert.deepEqual(parsePicks(raw), [])
  assert.deepEqual(parsePicks('{"v":1,"picks":[{"id":"a","title":"A","bytes":-3},{"id":"a","title":"A2"},{"title":"no id"}]}'), [{ id: "a", title: "A", bytes: 0, added: "" }])
})

test("sizes and totals", () => {
  assert.equal(formatSize(0), "—")
  assert.equal(formatSize(41_023_455_232), "41.0 GB")
  assert.equal(formatSize(1_400_000_000_000), "1.4 TB")
  assert.equal(totalBytes([p("a", 2e9), p("b", 0)]), 2e9)
})

test("submission: validation, readable list and every field declared in the skeleton", () => {
  assert.equal(validate("  ", "", 1), "name")
  assert.equal(validate("x".repeat(61), "", 1), "name")
  assert.equal(validate("Ana", "x".repeat(1001), 1), "note")
  assert.equal(validate("Ana", "", 0), "empty")
  assert.equal(validate("Ana", "", 2), null)
  const picks = [p("a", 12.4e9), p("b", 0)]
  const hrefFor = (id: string) => (id === "a" ? "https://site.example/concerts/a" : null)
  assert.equal(listText(picks, hrefFor), "1. Band — Show a (12.4 GB)\nhttps://site.example/concerts/a\n\n2. Band — Show b")
  const fields = formFields({ name: " Ana ", note: "", picks, hrefFor })
  assert.equal(fields.name, "Ana")
  assert.equal(fields.total, "2 concerts · 12.4 GB")
  assert.equal(fields.subject, "🎸 Ana picked 2 concerts · 12.4 GB")
  assert.equal(fields.note, "—")
  const skeleton = formSkeleton()
  for (const key of Object.keys(fields)) if (key !== "form-name") assert.match(skeleton, new RegExp(`name="${key}"`))
})
