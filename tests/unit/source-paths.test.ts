import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync, realpathSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { findOverlap, pathsOverlap, resolveSourcePath } from "../../src/lib/sources/paths.ts"

const sources = [
  { id: "a", name: "Internal", path: "/Users/me/Music/Concerts" },
  { id: "b", name: "External", path: "/Volumes/Ext/Shows" },
]

test("equal paths overlap", () => assert.equal(pathsOverlap("/a/b", "/a/b"), true))
test("a folder inside a source overlaps", () => assert.equal(findOverlap("/Users/me/Music/Concerts/Videos", sources)?.id, "a"))
test("a folder containing a source overlaps", () => assert.equal(findOverlap("/Users/me/Music", sources)?.id, "a"))
test("a sibling with a shared name prefix does not overlap", () => {
  assert.equal(pathsOverlap("/a/b", "/a/bc"), false)
  assert.equal(findOverlap("/Users/me/Music/Concerts2", sources), null)
})
test("trailing slashes don't matter", () => assert.equal(findOverlap("/Volumes/Ext/Shows/", sources)?.id, "b"))
test("relocating a source to its own path is allowed", () => assert.equal(findOverlap("/Volumes/Ext/Shows", sources, "b"), null))
test("an unrelated folder is allowed", () => assert.equal(findOverlap("/Volumes/Other", sources), null))

test("resolveSourcePath validates and resolves symlinks", async () => {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), "cv-paths-")))
  const real = path.join(root, "real")
  mkdirSync(real)
  symlinkSync(real, path.join(root, "link"))
  writeFileSync(path.join(root, "file.txt"), "x")

  assert.deepEqual(await resolveSourcePath(path.join(root, "link")), { ok: true, path: real })
  assert.deepEqual(await resolveSourcePath("relative/path"), { ok: false, error: "notAbsolute" })
  assert.deepEqual(await resolveSourcePath(path.join(root, "nope")), { ok: false, error: "notFound" })
  assert.deepEqual(await resolveSourcePath(path.join(root, "file.txt")), { ok: false, error: "notDirectory" })

  // A symlink into an existing source is caught once resolved.
  const resolved = await resolveSourcePath(path.join(root, "link"))
  assert.ok(resolved.ok)
  assert.equal(findOverlap(resolved.path, [{ id: "x", name: "Real", path: real }])?.id, "x")
})
