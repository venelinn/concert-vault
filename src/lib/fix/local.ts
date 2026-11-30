// Local "fix a wrong match" operations (FR-046–FR-049, research R15). Read-only on media.

import { randomUUID } from "node:crypto"
import { readdir, stat } from "node:fs/promises"
import path from "node:path"
import { processImage, readArtworkSource, removeCached, saveOriginal, type ArtworkRole } from "../artwork/process.ts"
import { findConcertArtwork, upsertConcertArtwork } from "../artwork/repo.ts"
import { getConcert, setOverrides, type ConcertRow } from "../db/concerts.ts"
import { transaction, type Db } from "../db/connection.ts"
import { getSource, isOnline } from "../db/sources.ts"
import { stmt } from "../db/statements.ts"
import { artistKey as toArtistKey } from "../duplicates/keys.ts"
import { classify } from "../scan/media-types.ts"
import type { Candidate, DirNode, FileEntry } from "../scan/recognize.ts"
import { walkSource } from "../scan/walk.ts"

export type FieldChange = { field: string; before: string | number | null; after: string | number | null }

function flatten(node: DirNode, prefix: string): FileEntry[] {
  const own = node.files.map((f) => ({ ...f, relPath: `${prefix}/${f.relPath}` }))
  return [...own, ...node.dirs.flatMap((d) => flatten(d, prefix))]
}

/** Rebuilds the recognition candidate for one concert by reading only its folder (or file + sidecars). */
export async function candidateFor(sourcePath: string, concert: ConcertRow): Promise<Candidate | null> {
  if (concert.kind === "folder") {
    const walk = await walkSource(path.join(sourcePath, concert.rel_path))
    if (!walk.complete) return null
    const files = flatten(walk.root, concert.rel_path)
    const media = files.filter((f) => ["audio", "video"].includes(classify(f.name)))
    if (media.length === 0) return null
    const top = (f: FileEntry) => path.posix.dirname(f.relPath) === concert.rel_path
    return {
      relPath: concert.rel_path,
      kind: "folder",
      name: path.posix.basename(concert.rel_path),
      mediaFiles: media,
      imageFiles: files.filter((f) => classify(f.name) === "image"),
      nfoFiles: files.filter((f) => classify(f.name) === "nfo" && top(f)),
    }
  }
  const abs = path.join(sourcePath, concert.rel_path)
  const info = await stat(abs).catch(() => null)
  if (!info?.isFile()) return null
  const dir = path.posix.dirname(concert.rel_path)
  const base = path.posix.basename(concert.rel_path)
  const stemOf = (n: string) => n.replace(/\.[^.]+$/, "").toLowerCase()
  const stem = stemOf(base)
  const siblings: FileEntry[] = []
  for (const name of await readdir(path.dirname(abs))) {
    if (name === base || ![stem, `${stem}-poster`, `${stem}-fanart`, `${stem}-backdrop`].includes(stemOf(name))) continue
    const st = await stat(path.join(path.dirname(abs), name)).catch(() => null)
    if (st?.isFile()) siblings.push({ name, relPath: dir === "." ? name : `${dir}/${name}`, size: st.size, mtimeMs: st.mtimeMs })
  }
  return {
    relPath: concert.rel_path,
    kind: "file",
    name: base,
    mediaFiles: [{ name: base, relPath: concert.rel_path, size: info.size, mtimeMs: info.mtimeMs }],
    imageFiles: siblings.filter((f) => classify(f.name) === "image"),
    nfoFiles: siblings.filter((f) => classify(f.name) === "nfo"),
  }
}

const SCANNED = ["scanned_artist", "scanned_date", "scanned_venue", "scanned_city", "format", "media_type", "duration_seconds"] as const

/** "Refresh from files" for one concert (FR-047). Returns the changed scanned values. */
export async function refreshConcert(
  db: Db,
  concertId: string,
  syncOne: (db: Db, sourceId: string, candidate: Candidate) => Promise<void>,
): Promise<{ ok: true; changes: FieldChange[] } | { ok: false; error: "concertNotFound" | "sourceOffline" | "concertMoved" }> {
  const before = getConcert(db, concertId)
  if (!before) return { ok: false, error: "concertNotFound" }
  const source = getSource(db, before.source_id)
  if (!source || !(await isOnline(source.path)) || before.status === "missing") return { ok: false, error: "sourceOffline" }
  const candidate = await candidateFor(source.path, before)
  if (!candidate) return { ok: false, error: "concertMoved" }
  await syncOne(db, source.id, candidate)
  const after = getConcert(db, concertId)
  if (!after) return { ok: false, error: "concertNotFound" }
  const changes = SCANNED.filter((k) => before[k] !== after[k]).map((k) => ({ field: k, before: before[k], after: after[k] }))
  return { ok: true, changes }
}

/** Concerts whose effective artist normalizes to `fromKey` (FR-049 preview). */
export function concertsOfArtist(db: Db, fromKey: string): string[] {
  return (stmt(db, "SELECT id FROM concert WHERE artist_key = ?").all(fromKey) as { id: string }[]).map((r) => r.id)
}

/** Renames an artist on every matching concert by setting the artist correction (FR-049). */
export function renameArtist(db: Db, fromKey: string, to: string): number {
  const name = to.trim()
  if (!name || name.length > 200) return 0
  const ids = concertsOfArtist(db, fromKey)
  if (toArtistKey(name) === fromKey && ids.every((id) => getConcert(db, id)?.artist_override === name)) return 0
  transaction(db, () => {
    for (const id of ids) setOverrides(db, id, { artist: name })
  })
  return ids.length
}

/**
 * Owner-supplied artwork (FR-046): stored like other artwork, origin "manual". You can keep several per
 * use; the one you pick is in use. The same `sourceRef` in the same use updates that image instead of
 * adding a copy. The original is kept (in the data folder) so it can be cropped again for the other use.
 */
export async function addManualConcertArtwork(
  db: Db,
  concertId: string,
  role: Exclude<ArtworkRole, "logo">,
  bytes: Uint8Array,
  sourceRef: string,
): Promise<string> {
  const id = findConcertArtwork(db, concertId, "manual", sourceRef, role)?.id ?? randomUUID()
  const processed = await processImage(bytes, role, id)
  await saveOriginal(id, bytes)
  return upsertConcertArtwork(db, { concertId, origin: "manual", role, sourceRef, sourceSize: bytes.byteLength, sourceMtime: null, rank: 0, id }, processed)
}

/**
 * Uses one of your images for the other use too (poster ↔ backdrop), cropped again from the kept
 * original (or, for images added before originals were kept, from the largest cached size).
 * Returns the new artwork id, or null when the image isn't yours or can't be read.
 */
export async function reuseManualArtwork(db: Db, concertId: string, artworkId: string, role: Exclude<ArtworkRole, "logo">): Promise<string | null> {
  const row = stmt(db, "SELECT cache_key, source_ref, role FROM artwork WHERE id = ? AND concert_id = ? AND origin = 'manual'").get(artworkId, concertId) as
    | { cache_key: string; source_ref: string; role: string }
    | undefined
  if (!row || row.role === role) return null
  const bytes = await readArtworkSource(row.cache_key)
  if (!bytes) return null
  return addManualConcertArtwork(db, concertId, role, bytes, row.source_ref)
}

/** Removes owner-supplied artwork (only `manual` origin). */
export async function removeManualArtwork(db: Db, artworkId: string): Promise<boolean> {
  const row = stmt(db, "SELECT cache_key FROM artwork WHERE id = ? AND origin = 'manual'").get(artworkId) as { cache_key: string } | undefined
  if (!row) return false
  stmt(db, "DELETE FROM artwork WHERE id = ?").run(artworkId)
  await removeCached(row.cache_key)
  return true
}

/** Sets (or clears, with null) the owner's explicit poster/backdrop choice (FR-036). */
export function chooseConcertArtwork(db: Db, concertId: string, role: "poster" | "backdrop", artworkId: string | null): boolean {
  const concert = getConcert(db, concertId)
  if (!concert) return false
  if (artworkId) {
    const art = stmt(db, "SELECT role, concert_id, artist_key FROM artwork WHERE id = ?").get(artworkId) as
      | { role: string; concert_id: string | null; artist_key: string | null }
      | undefined
    const owned = art && (art.concert_id === concertId || (art.artist_key !== null && art.artist_key === concert.artist_key))
    if (!owned || art.role !== role) return false
  }
  stmt(db, `UPDATE concert SET ${role === "poster" ? "poster_artwork_id" : "backdrop_artwork_id"} = ? WHERE id = ?`).run(artworkId, concertId)
  return true
}
