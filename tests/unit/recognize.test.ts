import { test } from "node:test"
import assert from "node:assert/strict"
import { recognize, type DirNode, type FileEntry } from "../../src/lib/scan/recognize.ts"

const f = (relPath: string): FileEntry => ({ name: relPath.split("/").pop()!, relPath, size: 100, mtimeMs: 0 })
const d = (relPath: string, files: string[], dirs: DirNode[] = []): DirNode => ({
  name: relPath.split("/").pop() ?? "",
  relPath,
  files: files.map((name) => f(relPath ? `${relPath}/${name}` : name)),
  dirs,
})

const summary = (root: DirNode) =>
  recognize(root)
    .map((c) => `${c.kind}:${c.relPath}:${c.mediaFiles.length}`)
    .sort()

test("rule 1: media files directly in the source root are each a concert", () => {
  const root = d("", ["Loose Show 2001.mp3", "Other 1999.flac", "readme.txt", "cover.jpg"])
  assert.deepEqual(summary(root), ["file:Loose Show 2001.mp3:1", "file:Other 1999.flac:1"])
})

test("rule 2: files with different dates in one folder are one concert each", () => {
  const root = d("", [], [d("Videos", ["Phish 1995-12-31 MSG.mkv", "Phish 1997-11-22 Hampton.mkv"])])
  assert.deepEqual(summary(root), [
    "file:Videos/Phish 1995-12-31 MSG.mkv:1",
    "file:Videos/Phish 1997-11-22 Hampton.mkv:1",
  ])
})

test("rule 3: a folder of tracks is one concert; non-media files are ignored", () => {
  const root = d("", [], [d("Radiohead - 1997-06-28 - Glastonbury, Pilton", ["01 Lucky.flac", "02 Airbag.flac", "03 Karma.flac", "info.txt", "folder.jpg"])])
  const [c] = recognize(root)
  assert.equal(c.kind, "folder")
  assert.equal(c.mediaFiles.length, 3)
  assert.deepEqual(c.imageFiles.map((i) => i.name), ["folder.jpg"])
})

test("rule 3: tracks sharing the same date stay one concert", () => {
  const root = d("", [], [d("Show", ["gd77-05-08 d1t01.flac", "gd77-05-08 d1t02.flac"])])
  assert.deepEqual(summary(root), ["folder:Show:2"])
})

test("disc sub-folders (CD1, Disc 2, VIDEO_TS) merge into their parent concert", () => {
  const show = d("Sigur Rós - 2008-11-21 - Alexandra Palace, London", [], [
    d("Sigur Rós - 2008-11-21 - Alexandra Palace, London/CD1", ["01.flac", "02.flac"]),
    d("Sigur Rós - 2008-11-21 - Alexandra Palace, London/Disc 2", ["01.flac"]),
  ])
  const dvd = d("Concert DVD 2001", [], [d("Concert DVD 2001/VIDEO_TS", ["VTS_01_1.VOB", "VTS_01_2.VOB"])])
  assert.deepEqual(summary(d("", [], [show, dvd])), [
    "folder:Concert DVD 2001:2",
    "folder:Sigur Rós - 2008-11-21 - Alexandra Palace, London:3",
  ])
})

test("non-disc sub-folders are visited independently", () => {
  const artist = d("Phish", [], [d("Phish/1995-12-31 late show", ["a.mkv"]), d("Phish/1996-10-31", ["b.flac", "c.flac"])])
  assert.deepEqual(summary(d("", [], [artist])), ["folder:Phish/1995-12-31 late show:1", "folder:Phish/1996-10-31:2"])
})

test("folders without media produce no concerts", () => {
  assert.deepEqual(summary(d("", [], [d("Empty", ["notes.txt", "cover.jpg"])])), [])
})

test("Blu-ray BDMV/STREAM structures merge into the show folder", () => {
  const show = d("Pink Floyd - PULSE 1994", [], [d("Pink Floyd - PULSE 1994/BDMV", [], [d("Pink Floyd - PULSE 1994/BDMV/STREAM", ["00001.m2ts", "00002.m2ts"])])])
  assert.deepEqual(summary(d("", [], [show])), ["folder:Pink Floyd - PULSE 1994:2"])
})

test("raw Blu-ray and DVD structures are never scanned (kept as backups)", async () => {
  const { isIgnoredFile, isIgnoredFolder } = await import("../../src/lib/scan/media-types.ts")
  for (const name of ["BDMV", "bdmv", "CERTIFICATE", "MAKEMKV", "VIDEO_TS", "AUDIO_TS"]) assert.equal(isIgnoredFolder(name), true)
  for (const name of ["Disc 1", "DVD 2", "Pink Floyd - PULSE 1994"]) assert.equal(isIgnoredFolder(name), false)
  assert.equal(isIgnoredFile("VTS_03_1.VOB"), true)
  assert.equal(isIgnoredFile("Extreme - Take Us Alive 2009.mkv"), false)
})

test("rule 3a: a concert's extras folder joins it as extras, not a concert of its own", () => {
  const madonna = d("Madonna/Madonna - Rebel Heart Tour [2016]", ["Madonna - Rebel Heart Tour [2016].mkv"], [
    d("Madonna/Madonna - Rebel Heart Tour [2016]/EXTRAS", ["01. Tears Of A Clown.mkv", "02. Like A Prayer.mkv"]),
  ])
  const delain = d("Delain - Live At Paradiso", ["Delain - Live At Paradiso [2017].mkv"], [d("Delain - Live At Paradiso/Bonus", ["1. We Are The Others.mkv"])])
  const stones = d("The Rolling Stones - Havana Moon (2016)", ["Havana Moon.mkv"], [
    d("The Rolling Stones - Havana Moon (2016)/Bonus tracks", ["1.Tumbling Dice .mkv", "2.Miss You .mkv"]),
  ])
  const out = recognize(d("", [], [d("Madonna", [], [madonna]), delain, stones]))
  assert.deepEqual(out.map((c) => `${c.relPath}:${c.mediaFiles.length}+${c.extraFiles?.length ?? 0}`).sort(), [
    "Delain - Live At Paradiso:1+1",
    "Madonna/Madonna - Rebel Heart Tour [2016]:1+2",
    "The Rolling Stones - Havana Moon (2016):1+2",
  ])
})

test("rule 3a: an extras folder whose parent has no show of its own stays a folder", () => {
  const root = d("", [], [d("Collection", [], [d("Collection/Bonus", ["a 2001.mkv"])])])
  assert.deepEqual(summary(root), ["folder:Collection/Bonus:1"])
})

test("rule 3a: extras folder names", async () => {
  const { isExtrasFolder } = await import("../../src/lib/scan/recognize.ts")
  for (const name of ["EXTRAS", "Extras", "Extra", "Bonus", "Bonus tracks", "Bonus Features", "Featurettes", "Special Features", "Behind the Scenes"]) assert.equal(isExtrasFolder(name), true, name)
  for (const name of ["Disc 2", "Extreme", "Bonus Disc 1990 Live", "Live"]) assert.equal(isExtrasFolder(name), false, name)
})
