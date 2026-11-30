// Sync step that collects a concert's local artwork (FR-033 steps 1–3, research R11):
// folder images → embedded cover → video frame. Re-processes only when the source file changed.

import { access } from "node:fs/promises"
import path from "node:path"
import { randomUUID } from "node:crypto"
import { transaction } from "../db/connection.ts"
import { stmt } from "../db/statements.ts"
import { createLimiter } from "../scan/limit.ts"
import { backdropRank, classify, posterRank } from "../scan/media-types.ts"
import type { FileEntry } from "../scan/recognize.ts"
import type { AfterMergeHook } from "../scan/runner.ts"
import { withBestFrame } from "./ffmpeg.ts"
import { cachePath, fitFor, processImage, removeCached, type ArtworkRole, type Processed } from "./process.ts"
import { findConcertArtwork, pruneLocalArtwork, upsertConcertArtwork } from "./repo.ts"
import type { ArtworkOrigin } from "./choose.ts"

// Frame grabs seek inside large videos: keep them few at a time on external drives.
const frameLimit = createLimiter(2)
const imageLimit = createLimiter(3)

type Spec = { origin: ArtworkOrigin; role: ArtworkRole; sourceRef: string; sourceSize: number | null; sourceMtime: string | null; rank: number }

async function cached(cacheKey: string): Promise<boolean> {
  try {
    await access(cachePath(cacheKey, "sm"))
    return true
  } catch {
    return false
  }
}

function mtimeIso(f: FileEntry): string {
  return new Date(f.mtimeMs).toISOString()
}

export const collectArtwork: AfterMergeHook = async ({ db, concertId, source, candidate, tags }) => {
  const keep = new Set<string>()

  /** Returns true when an up-to-date row exists (and records it as kept). */
  const isFresh = async (spec: Spec): Promise<boolean> => {
    const existing = findConcertArtwork(db, concertId, spec.origin, spec.sourceRef, spec.role)
    // Images processed before shapes were handled (fit unset) are re-made when their shape is far off.
    const fitted = existing?.fit != null || spec.origin === "video_frame" || (existing && fitFor(spec.role, existing.width, existing.height) === "crop")
    if (existing && fitted && existing.source_size === spec.sourceSize && existing.source_mtime === spec.sourceMtime && (await cached(existing.cache_key))) {
      keep.add(existing.id)
      return true
    }
    return false
  }

  const save = (spec: Spec, id: string, processed: Processed) => {
    keep.add(upsertConcertArtwork(db, { concertId, ...spec, id }, processed))
  }

  const idFor = (spec: Spec) => findConcertArtwork(db, concertId, spec.origin, spec.sourceRef, spec.role)?.id ?? randomUUID()

  const processFile = async (spec: Spec, input: string | Uint8Array) => {
    if (await isFresh(spec)) return true
    const id = idFor(spec)
    try {
      save(spec, id, await imageLimit(() => processImage(input, spec.role, id)))
      return true
    } catch {
      return false // unreadable image: next artwork source is used (edge case "Very large or unusual images")
    }
  }

  // 1. Folder images: the best-named poster, plus a named backdrop if any.
  const images = [...candidate.imageFiles].sort((a, b) => posterRank(a.name) - posterRank(b.name))
  let hasPoster = false
  let hasBackdrop = false
  const posterImage = images[0]
  if (posterImage) {
    hasPoster = await processFile(
      { origin: "folder", role: "poster", sourceRef: posterImage.relPath, sourceSize: posterImage.size, sourceMtime: mtimeIso(posterImage), rank: posterRank(posterImage.name) },
      path.join(source.path, posterImage.relPath),
    )
  }
  const backdropImage = images
    .filter((f) => backdropRank(f.name) !== null)
    .sort((a, b) => (backdropRank(a.name) ?? 9) - (backdropRank(b.name) ?? 9))[0]
  if (backdropImage) {
    hasBackdrop = await processFile(
      { origin: "folder", role: "backdrop", sourceRef: backdropImage.relPath, sourceSize: backdropImage.size, sourceMtime: mtimeIso(backdropImage), rank: backdropRank(backdropImage.name) ?? 0 },
      path.join(source.path, backdropImage.relPath),
    )
  }

  // 2. Embedded cover art (audio), when there is no folder poster.
  const first = candidate.mediaFiles[0]
  if (!hasPoster && tags.picture && first) {
    hasPoster = await processFile(
      { origin: "embedded", role: "poster", sourceRef: first.relPath, sourceSize: first.size, sourceMtime: mtimeIso(first), rank: 0 },
      tags.picture.data,
    )
  }

  // 3. Video frame: poster when nothing better exists, backdrop whenever no named backdrop exists.
  const videos = candidate.mediaFiles.filter((f) => classify(f.name) === "video").sort((a, b) => b.size - a.size)
  const video = videos[0]
  if (video && (!hasPoster || !hasBackdrop)) {
    const base = { origin: "video_frame" as const, sourceRef: video.relPath, sourceSize: video.size, sourceMtime: mtimeIso(video), rank: 0 }
    const wanted: Spec[] = []
    if (!hasPoster) wanted.push({ ...base, role: "poster" })
    if (!hasBackdrop) wanted.push({ ...base, role: "backdrop" })
    const stale: Spec[] = []
    for (const spec of wanted) if (!(await isFresh(spec))) stale.push(spec)
    if (stale.length > 0) {
      const row = stmt(db, "SELECT duration_seconds FROM media_file WHERE concert_id = ? AND rel_path = ?").get(concertId, video.relPath) as
        | { duration_seconds: number | null }
        | undefined
      await frameLimit(() =>
        withBestFrame(path.join(source.path, video.relPath), row?.duration_seconds ?? null, async (frame) => {
          for (const spec of stale) {
            const id = idFor(spec)
            try {
              save(spec, id, await processImage(frame, spec.role, id, "crop"))
            } catch {
              // ignore: generated poster remains
            }
          }
        }),
      )
    }
  }

  const removed = transaction(db, () => pruneLocalArtwork(db, concertId, keep))
  await Promise.all(removed.map(removeCached))
}
