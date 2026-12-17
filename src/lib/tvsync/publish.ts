// Writes the TV snapshot into the NAS sync folder (spec 003, contracts/nas-snapshot.md "Publish
// order"): new immutable files first, then manifest.json by rename, then files neither the new nor
// the previous manifest uses. Writes only inside the folder (FR-007); media is never touched.

import { createHash } from "node:crypto"
import { copyFile, mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises"
import path from "node:path"
import type { Db } from "../db/connection.ts"
import { listSources } from "../db/sources.ts"
import { normalizeText } from "../search/normalize.ts"
import type { SmbMount } from "./nas-paths.ts"
import { findLeaks } from "./scan.ts"
import { buildCatalog, SNAPSHOT_FORMAT, type NasCatalog } from "./snapshot.ts"

export type Manifest = {
  format: number
  version: string
  catalog: string
  files: { path: string; size: number }[]
  /** Per TV device id: the newest viewing change the Mac has merged (research N6). */
  merged: Record<string, string>
}

export type PublishResult = { version: string; concerts: number; files: number; written: number; removed: number; changed: boolean }

export class PublishError extends Error {}

const MANIFEST = "manifest.json"
const SUBDIRS = ["art", "thumbs"]

async function readManifest(folder: string): Promise<Manifest | null> {
  try {
    const m = JSON.parse(await readFile(path.join(folder, MANIFEST), "utf8")) as Manifest
    return m.format === SNAPSHOT_FORMAT && Array.isArray(m.files) ? m : null
  } catch {
    return null
  }
}

async function sizeOf(file: string): Promise<number | null> {
  try {
    return (await stat(file)).size
  } catch {
    return null
  }
}

/** A path inside [folder]; throws if [name] would escape it. */
function inside(folder: string, name: string): string {
  const target = path.resolve(folder, name)
  if (target !== folder && !target.startsWith(folder + path.sep)) throw new PublishError(`refusing to write outside the sync folder: ${name}`)
  return target
}

/**
 * Publishes [catalog] and [files] (snapshot path → source file) into [folder]. Unchanged snapshots
 * write nothing; [merged] goes into the manifest as is.
 */
export async function writeSnapshot(
  folder: string,
  catalog: NasCatalog,
  files: Map<string, string>,
  merged: Record<string, string> = {},
  now = new Date(),
): Promise<PublishResult> {
  const root = path.resolve(folder)
  const previous = await readManifest(root)
  const json = JSON.stringify(catalog)
  const catalogName = `catalog-${createHash("sha256").update(json).digest("hex").slice(0, 16)}.json`

  for (const dir of SUBDIRS) await mkdir(inside(root, dir), { recursive: true })
  let written = 0
  const entries: { path: string; size: number }[] = []

  // 1. Immutable files that aren't there yet.
  const catalogPath = inside(root, catalogName)
  if ((await sizeOf(catalogPath)) === null) {
    await writeFile(catalogPath + ".tmp", json)
    await rename(catalogPath + ".tmp", catalogPath)
    written++
  }
  entries.push({ path: catalogName, size: Buffer.byteLength(json) })
  // Snapshot files never change once written (their names carry a version), so one listing per folder
  // and the last manifest's sizes say what's there: no per-file round trip to the NAS on every run.
  const known = new Map((previous?.files ?? []).map((f) => [f.path, f.size]))
  const present = new Set(
    (await Promise.all(SUBDIRS.map(async (d) => (await readdir(inside(root, d)).catch(() => [] as string[])).map((n) => `${d}/${n}`)))).flat(),
  )
  for (const [name, source] of [...files].sort(([a], [b]) => a.localeCompare(b))) {
    const target = inside(root, name)
    let size = present.has(name) ? (known.get(name) ?? (await sizeOf(target))) : null
    if (size === null) {
      await copyFile(source, target + ".tmp")
      await rename(target + ".tmp", target)
      size = (await stat(target)).size
      written++
    }
    entries.push({ path: name, size })
  }

  const unchanged =
    previous !== null &&
    previous.catalog === catalogName &&
    previous.files.length === entries.length &&
    previous.files.every((f, i) => f.path === entries[i].path) &&
    JSON.stringify(previous.merged ?? {}) === JSON.stringify(merged)
  if (unchanged) {
    return { version: previous.version, concerts: catalog.concerts.length, files: entries.length, written, removed: 0, changed: false }
  }

  // 2. The manifest, last, replaced in one rename (readers see the old or the new snapshot).
  const manifest: Manifest = { format: SNAPSHOT_FORMAT, version: now.toISOString(), catalog: catalogName, files: entries, merged }
  await writeFile(inside(root, MANIFEST + ".tmp"), JSON.stringify(manifest, null, 1))
  await rename(inside(root, MANIFEST + ".tmp"), inside(root, MANIFEST))

  // 3. Files neither the new nor the previous manifest needs (a TV may still be reading the previous one).
  const keep = new Set([MANIFEST, ...entries.map((e) => e.path), ...(previous ? [previous.catalog, ...previous.files.map((f) => f.path)] : [])])
  let removed = 0
  const candidates = [
    ...(await readdir(root)).filter((n) => /^catalog-[0-9a-f]{16}\.json$/.test(n)),
    ...(
      await Promise.all(SUBDIRS.map(async (d) => (await readdir(inside(root, d)).catch(() => [] as string[])).map((n) => `${d}/${n}`)))
    ).flat(),
  ]
  for (const name of candidates) {
    if (keep.has(name)) continue
    await rm(inside(root, name), { force: true })
    removed++
  }
  return { version: manifest.version, concerts: catalog.concerts.length, files: entries.length, written, removed, changed: true }
}

/** Builds the snapshot from the database and publishes it into [folder] (refused if anything leaks). */
export async function publish(
  db: Db,
  folder: string,
  mounts: SmbMount[],
  merged: Record<string, string> = {},
): Promise<PublishResult> {
  const { catalog, files } = await buildCatalog(db, mounts)
  const leaks = findLeaks(catalog, listSources(db))
  // Notes never leave the Mac: refuse if any note's text turns up anywhere, even normalized. A note
  // that only repeats its own concert's public details (e.g. the show's name) holds nothing private.
  const text = normalizeText(JSON.stringify(catalog))
  const notes = db
    .prepare(
      `SELECT id, notes, COALESCE(artist_override, scanned_artist) AS artist, title, venue_override, scanned_venue,
              city_override, scanned_city, date_override, scanned_date, plot, performers
       FROM concert WHERE length(trim(notes)) >= 8`,
    )
    .all() as ({ id: string; notes: string } & Record<string, string | null>)[]
  for (const n of notes) {
    const note = normalizeText(n.notes)
    if (!text.includes(note)) continue
    const own = normalizeText(Object.entries(n).filter(([k]) => k !== "id" && k !== "notes").map(([, v]) => v ?? "").join(" \n "))
    if (!own.includes(note)) leaks.push({ at: `concert ${n.id}`, reason: "notes" })
  }
  if (leaks.length > 0) throw new PublishError(`snapshot not published: ${leaks.length} forbidden value(s), first at ${leaks[0].at} (${leaks[0].reason})`)
  return writeSnapshot(folder, catalog, files, merged)
}
