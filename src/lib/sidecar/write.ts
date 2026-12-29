// Kodi/Jellyfin sidecar writer (FR-055, Constitution IV v2.0.0, research R17).
// Adds `movie.nfo` / `<stem>.nfo`, `poster.jpg`, `fanart.jpg`, `clearlogo.png` next to media —
// only when the owner opted in. Never modifies media, never overwrites a file it didn't write.

import { createHash, randomUUID } from "node:crypto"
import { readFile, rename, rm, stat, writeFile } from "node:fs/promises"
import path from "node:path"
import sharp from "sharp"
import { existingCachePath } from "../artwork/process.ts"
import { artistLogo, resolveConcertArt } from "../artwork/repo.ts"
import { effective, effectiveTitle, getConcert, listMediaFiles, type ConcertRow } from "../db/concerts.ts"
import { buildSetlist, namedChapters, ogmChapters, setlistText, trackTitle, type Chapter, type Setlist } from "../setlist.ts"
import { nowIso, type Db } from "../db/connection.ts"
import { getSource, isOnline } from "../db/sources.ts"
import { stmt } from "../db/statements.ts"

export type SidecarKind = "nfo" | "poster" | "fanart" | "clearlogo" | "chapters"
export type SidecarOutcome = { kind: SidecarKind; relPath: string; result: "written" | "unchanged" | "skipped-not-ours" | "no-artwork" }

/** Kodi/Jellyfin movie-style names for a concert (folder vs. single file). */
export function sidecarNames(concert: Pick<ConcertRow, "kind" | "rel_path">): Record<Exclude<SidecarKind, "chapters">, string> {
  if (concert.kind === "folder") {
    const dir = concert.rel_path
    return {
      nfo: path.posix.join(dir, "movie.nfo"),
      poster: path.posix.join(dir, "poster.jpg"),
      fanart: path.posix.join(dir, "fanart.jpg"),
      clearlogo: path.posix.join(dir, "clearlogo.png"),
    }
  }
  const dir = path.posix.dirname(concert.rel_path)
  const stem = path.posix.basename(concert.rel_path).replace(/\.[^.]+$/, "")
  const at = (name: string) => (dir === "." ? name : path.posix.join(dir, name))
  return {
    nfo: at(`${stem}.nfo`),
    poster: at(`${stem}-poster.jpg`),
    fanart: at(`${stem}-fanart.jpg`),
    clearlogo: at(`${stem}-clearlogo.png`),
  }
}

/** "<dir>/<video stem>.chapters.txt" next to a media file. */
export function chaptersFileName(mediaRelPath: string): string {
  return mediaRelPath.replace(/\.[^./]+$/, "") + ".chapters.txt"
}

const xml = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")

/** Kodi `<movie>` NFO. The band becomes a movie "set" so Kodi groups its concerts. */
export function buildNfo(concert: ConcertRow, genre: string | null, setlist: Setlist | null = null): string {
  const e = effective(concert)
  // Never the bare file name ("8 Happy Years.m4v"): it would come back as the title on the next sync.
  const title = effectiveTitle(concert) ?? e.venue ?? e.artist ?? trackTitle(path.posix.basename(concert.rel_path))
  // Title is the show only; the band is in <artist> and <set>, so the NFO round-trips cleanly on re-read.
  const lines = [`  <title>${xml(title)}</title>`]
  if (e.date) lines.push(`  <year>${e.date.slice(0, 4)}</year>`)
  if (e.date && e.date.length === 10) lines.push(`  <premiered>${e.date}</premiered>`)
  const plot = [concert.plot, setlist ? setlistText(setlist) : null].filter(Boolean).join("\n\n")
  if (concert.plot) lines.push(`  <outline>${xml(concert.plot)}</outline>`)
  if (plot) lines.push(`  <plot>${xml(plot)}</plot>`)
  lines.push(`  <genre>${xml(genre ?? "Concert")}</genre>`, "  <tag>Concert</tag>")
  if (e.artist) lines.push(`  <set>\n    <name>${xml(e.artist)}</name>\n  </set>`, `  <artist>${xml(e.artist)}</artist>`)
  if ([e.venue, e.city].some(Boolean)) lines.push(`  <studio>${xml([e.venue, e.city].filter(Boolean).join(", "))}</studio>`)
  if (concert.match_provider === "tmdb" && concert.match_id) lines.push(`  <uniqueid type="tmdb" default="true">${xml(concert.match_id)}</uniqueid>`)
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<!-- Written by Concert Vault -->\n<movie>\n${lines.join("\n")}\n</movie>\n`
}

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex")
}

type SidecarRecord = { sha256: string; bytes: number; made_from: string | null }

function recordOf(db: Db, sourceId: string, relPath: string): SidecarRecord | undefined {
  return stmt(db, "SELECT sha256, bytes, made_from FROM sidecar_file WHERE source_id = ? AND rel_path = ?").get(sourceId, relPath) as SidecarRecord | undefined
}

/** Whether the file we wrote is still there at the size we wrote: a stat, no read (cheap over SMB). */
async function stillOurs(abs: string, record: SidecarRecord | undefined): Promise<boolean> {
  if (!record) return false
  try {
    return (await stat(abs)).size === record.bytes
  } catch {
    return false
  }
}

function sidecarPath(sourceRoot: string, relPath: string): string {
  const abs = path.resolve(sourceRoot, relPath)
  if (!abs.startsWith(path.resolve(sourceRoot) + path.sep)) throw new Error("Path escapes the source folder")
  return abs
}

/**
 * Writes one sidecar under the ownership guard. `madeFrom` names what the bytes were made from (an
 * artwork image and its version), so the next sync can tell an image is unchanged without encoding it.
 */
async function writeOne(db: Db, sourceId: string, sourceRoot: string, relPath: string, kind: SidecarKind, bytes: Uint8Array, madeFrom: string | null = null): Promise<SidecarOutcome> {
  const abs = sidecarPath(sourceRoot, relPath)
  const record = recordOf(db, sourceId, relPath)
  const hash = sha256(bytes)
  // Same content as last time and the file still has the size we wrote: nothing to read or write.
  if (record?.sha256 === hash && (await stillOurs(abs, record))) {
    if (madeFrom && record.made_from !== madeFrom) stmt(db, "UPDATE sidecar_file SET made_from = ? WHERE source_id = ? AND rel_path = ?").run(madeFrom, sourceId, relPath)
    return { kind, relPath, result: "unchanged" }
  }
  let current: Uint8Array | null = null
  try {
    current = await readFile(abs)
  } catch {
    current = null
  }
  if (current) {
    const currentHash = sha256(current)
    // Exists but not ours (or edited since we wrote it): leave it alone (Principle IV).
    if (!record || record.sha256 !== currentHash) return { kind, relPath, result: "skipped-not-ours" }
    if (currentHash === hash) return { kind, relPath, result: "unchanged" }
  }
  const tmp = `${abs}.cv-${randomUUID().slice(0, 8)}.tmp`
  try {
    await writeFile(tmp, bytes, { flag: "wx" })
    await rename(tmp, abs)
  } finally {
    await rm(tmp, { force: true })
  }
  stmt(
    db,
    `INSERT INTO sidecar_file (id, source_id, rel_path, kind, bytes, sha256, written_at, made_from) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (source_id, rel_path) DO UPDATE SET kind = excluded.kind, bytes = excluded.bytes, sha256 = excluded.sha256, written_at = excluded.written_at, made_from = excluded.made_from`,
  ).run(randomUUID(), sourceId, relPath, kind, bytes.byteLength, hash, nowIso(), madeFrom)
  return { kind, relPath, result: "written" }
}

/**
 * Writes "<video stem>.chapters.txt" next to one video (song titles the video itself lacks) under the
 * same ownership guard as every sidecar, and stores the chapters for the setlist. A sync reads the
 * file back (src/lib/scan/tags.ts). Refuses offline sources.
 */
export async function writeChapterFile(db: Db, concertId: string, mediaRelPath: string, chapters: Chapter[]): Promise<SidecarOutcome | { error: "notFound" | "offline" }> {
  const concert = getConcert(db, concertId)
  if (!concert) return { error: "notFound" }
  const source = getSource(db, concert.source_id)
  if (!source || !(await isOnline(source.path))) return { error: "offline" }
  const file = stmt(db, "SELECT id FROM media_file WHERE concert_id = ? AND rel_path = ?").get(concertId, mediaRelPath) as { id: string } | undefined
  if (!file) return { error: "notFound" }
  const outcome = await writeOne(db, source.id, source.path, chaptersFileName(mediaRelPath), "chapters", new TextEncoder().encode(ogmChapters(chapters)))
  if (outcome.result !== "skipped-not-ours") stmt(db, "UPDATE media_file SET chapters = ? WHERE id = ?").run(JSON.stringify(chapters), file.id)
  return outcome
}

/** The cached large image of an artwork and its version (the file's change time), or null. */
async function cachedSource(cacheKey: string, format: "jpeg" | "png"): Promise<{ file: string; madeFrom: string } | null> {
  const file = existingCachePath(cacheKey, "lg")
  if (!file) return null
  try {
    return { file, madeFrom: `${cacheKey}@${Math.round((await stat(file)).mtimeMs)}.${format}` }
  } catch {
    return null
  }
}

async function encoded(file: string, format: "jpeg" | "png"): Promise<Uint8Array | null> {
  try {
    const img = sharp(file)
    return new Uint8Array(format === "jpeg" ? await img.jpeg({ quality: 90, mozjpeg: true }).toBuffer() : await img.png().toBuffer())
  } catch {
    return null
  }
}

/**
 * Writes a concert's NFO and artwork next to its media. Refuses offline sources. Folder images
 * that came from the folder itself are never re-written (they are the owner's files).
 */
export async function saveConcertSidecars(db: Db, concertId: string): Promise<SidecarOutcome[] | { error: "notFound" | "offline" }> {
  const concert = getConcert(db, concertId)
  if (!concert) return { error: "notFound" }
  const source = getSource(db, concert.source_id)
  if (!source || !(await isOnline(source.path))) return { error: "offline" }
  try {
    await stat(path.join(source.path, concert.kind === "folder" ? concert.rel_path : path.dirname(concert.rel_path)))
  } catch {
    return { error: "offline" }
  }

  const names = sidecarNames(concert)
  const band = stmt(db, "SELECT genre FROM artist_lookup WHERE artist_key = ?").get(concert.artist_key) as { genre: string | null } | undefined
  const out: SidecarOutcome[] = []
  const files = listMediaFiles(db, concert.id)
  out.push(await writeOne(db, source.id, source.path, names.nfo, "nfo", new TextEncoder().encode(buildNfo(concert, band?.genre ?? null, buildSetlist(files)))))
  // Named chapters (song titles) as an OGM chapter file next to each video that has them.
  for (const f of files) {
    const chapters = namedChapters(f)
    if (chapters) out.push(await writeOne(db, source.id, source.path, chaptersFileName(f.rel_path), "chapters", new TextEncoder().encode(ogmChapters(chapters))))
  }

  const art = resolveConcertArt(db, concert)
  const images: ["poster" | "fanart" | "clearlogo", { id: string; origin: string } | null, "jpeg" | "png"][] = [
    ["poster", art.poster, "jpeg"],
    ["fanart", art.backdrop, "jpeg"],
    ["clearlogo", artistLogo(db, concert.artist_key), "png"],
  ]
  for (const [kind, view, format] of images) {
    if (!view || view.origin === "folder") {
      out.push({ kind, relPath: names[kind], result: "no-artwork" })
      continue
    }
    const row = stmt(db, "SELECT cache_key FROM artwork WHERE id = ?").get(view.id) as { cache_key: string } | undefined
    const from = row ? await cachedSource(row.cache_key, format) : null
    if (!from) {
      out.push({ kind, relPath: names[kind], result: "no-artwork" })
      continue
    }
    // Made from the same image as last time and still on disk at our size: no encoding, no read-back.
    const record = recordOf(db, source.id, names[kind])
    if (record?.made_from === from.madeFrom && (await stillOurs(sidecarPath(source.path, names[kind]), record))) {
      out.push({ kind, relPath: names[kind], result: "unchanged" })
      continue
    }
    const bytes = await encoded(from.file, format)
    out.push(bytes ? await writeOne(db, source.id, source.path, names[kind], kind, bytes, from.madeFrom) : { kind, relPath: names[kind], result: "no-artwork" })
  }
  return out
}
