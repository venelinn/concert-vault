// Shared scanner golden cases (spec 005 research S2, contracts/scan-golden.md). The TV's Kotlin port
// runs the same file (tv/app/src/test/.../library/ScanGoldenTest.kt): a scanner change on either side
// adds or edits a case first. GOLDEN_DUMP=1 prints what the Mac scanner produces for every case.

import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { classify, isIgnoredFile, isIgnoredFolder } from "../../src/lib/scan/media-types.ts"
import { recognize, type Candidate, type DirNode } from "../../src/lib/scan/recognize.ts"
import { nameFor } from "../../src/lib/scan/runner.ts"
import { resolveDetails } from "../../src/lib/scan/details.ts"
import { parseNfo } from "../../src/lib/scan/nfo.ts"
import { parseOgmChapters, usableChapters } from "../../src/lib/setlist.ts"
import type { TagInfo } from "../../src/lib/scan/tags.ts"

type CaseFile = { path: string; size?: number; text?: string }
type Case = { name: string; files: CaseFile[]; tags?: Record<string, Partial<TagInfo>>; tvSkip?: string; expect: Record<string, unknown>[] }

const golden = JSON.parse(readFileSync(new URL("../fixtures/scan-golden/cases.json", import.meta.url), "utf8")) as { format: number; cases: Case[] }

/** The tree `walkSource` would build: hidden entries, ignored folders/files and non-media kinds left out. */
function tree(files: CaseFile[]): DirNode {
  const root: DirNode = { name: "", relPath: "", files: [], dirs: [] }
  for (const file of files) {
    const parts = file.path.split("/")
    if (parts.some((p) => p.startsWith("."))) continue
    if (parts.slice(0, -1).some((p) => isIgnoredFolder(p))) continue
    const name = parts[parts.length - 1]
    if (classify(name) === "other" || isIgnoredFile(name)) continue
    let node = root
    for (const dirName of parts.slice(0, -1)) {
      let next = node.dirs.find((d) => d.name === dirName)
      if (!next) {
        next = { name: dirName, relPath: node.relPath ? `${node.relPath}/${dirName}` : dirName, files: [], dirs: [] }
        node.dirs.push(next)
      }
      node = next
    }
    node.files.push({ name, relPath: file.path, size: file.size ?? 100, mtimeMs: 0 })
  }
  const sort = (n: DirNode) => {
    n.files.sort((a, b) => a.name.localeCompare(b.name))
    n.dirs.sort((a, b) => a.name.localeCompare(b.name))
    n.dirs.forEach(sort)
  }
  sort(root)
  return root
}

const inside = (c: Candidate, relPath: string) => (c.kind === "folder" && c.relPath ? relPath.slice(c.relPath.length + 1) : relPath.split("/").pop()!)
const stem = (p: string) => p.replace(/\.[^./]+$/, "")

function concertOf(c: Candidate, texts: Map<string, string>, tags: Case["tags"]): Record<string, unknown> {
  const nfoText = [...c.nfoFiles]
    .sort((a, b) => Number(b.name.toLowerCase() === "movie.nfo") - Number(a.name.toLowerCase() === "movie.nfo"))
    .map((f) => texts.get(f.relPath))
    .find((t) => t !== undefined && parseNfo(t) !== null)
  const nfo = nfoText ? parseNfo(nfoText) : null
  const tag: TagInfo = { artist: null, date: null, venue: null, city: null, picture: null, ...(tags?.[c.mediaFiles[0]?.relPath] ?? {}) }
  const { fields } = resolveDetails(c, nameFor(c), tag, [], [], nfo)
  const songs = c.mediaFiles.flatMap((f) => {
    const text = classify(f.name) === "video" ? texts.get(`${stem(f.relPath)}.chapters.txt`) : undefined
    return (text ? (usableChapters(parseOgmChapters(text)) ?? []) : []).map((ch) => ch.title)
  })
  return {
    location: c.relPath,
    kind: c.kind,
    mediaType: fields.media_type,
    artist: fields.scanned_artist,
    date: fields.scanned_date,
    venue: fields.scanned_venue,
    city: fields.scanned_city,
    files: c.mediaFiles.map((f) => inside(c, f.relPath)),
    extras: (c.extraFiles ?? []).map((f) => inside(c, f.relPath)),
    images: c.imageFiles.map((f) => inside(c, f.relPath)),
    songs,
  }
}

export function scanCase(item: Case): Record<string, unknown>[] {
  const texts = new Map(item.files.filter((f) => f.text !== undefined).map((f) => [f.path, f.text!]))
  return recognize(tree(item.files))
    .map((c) => concertOf(c, texts, item.tags))
    .sort((a, b) => String(a.location).localeCompare(String(b.location)))
}

test("golden fixture has the expected format", () => {
  assert.equal(golden.format, 1)
  assert.ok(golden.cases.length > 0)
})

for (const item of golden.cases) {
  test(`golden: ${item.name}`, () => {
    const actual = scanCase(item)
    if (process.env.GOLDEN_DUMP) console.log(JSON.stringify({ name: item.name, actual }, null, 1))
    assert.equal(actual.length, item.expect.length, `concert count for "${item.name}": ${JSON.stringify(actual.map((a) => a.location))}`)
    item.expect.forEach((want, i) => {
      const got = actual[i]
      for (const key of Object.keys(want)) assert.deepEqual(got[key], want[key], `"${item.name}" concert ${i} field ${key}`)
    })
  })
}
