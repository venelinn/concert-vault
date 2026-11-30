// Image processing with sharp (research R11, FR-034, FR-043). Writes ONLY into the artwork cache
// inside the data directory — never next to the owner's media (Principle IV).

import { existsSync } from "node:fs"
import { access, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import sharp from "sharp"
import { artworkDir } from "../db/connection.ts"

export type ArtworkRole = "poster" | "backdrop" | "logo"
export type ArtworkSize = "sm" | "lg"

/** Output sizes per role: sm for grids/cards, lg for hero/detail (sharp on Retina screens). */
export const SIZES: Record<ArtworkRole, Record<ArtworkSize, { width: number; height: number }>> = {
  poster: { sm: { width: 400, height: 600 }, lg: { width: 1000, height: 1500 } },
  backdrop: { sm: { width: 1280, height: 720 }, lg: { width: 2560, height: 1440 } },
  logo: { sm: { width: 400, height: 200 }, lg: { width: 1000, height: 500 } },
}

/** Bump when sizes/quality change: older cached files no longer match and are rebuilt. */
export const CACHE_VERSION = 2

/**
 * How a source is fitted to its slot. Sources come in fixed shapes: TMDb posters 2:3, backdrops and
 * video frames 16:9, album covers (Cover Art Archive, fanart.tv) and artist photos (TheAudioDB,
 * fanart.tv) 1:1. Close shapes are cropped (smart crop for posters); far-off shapes, like a square
 * cover in a 2:3 poster, are placed whole on a blurred, darkened copy of themselves ("fill"), so
 * titles and faces aren't cut off.
 */
export type Fit = "crop" | "fill"

/** Slot shape (width ÷ height) per role. */
const SLOT_RATIO: Record<ArtworkRole, number> = { poster: 2 / 3, backdrop: 16 / 9, logo: 2 }
/** How far a source's shape may be from the slot's and still be cropped (×/÷). A square in a 2:3 poster is 1.5 off → fill; a 4:3 frame in 16:9 is 1.33 → crop. */
const CROP_TOLERANCE = 1.35

export function fitFor(role: ArtworkRole, width: number, height: number, prefer?: Fit): Fit {
  if (role === "logo" || prefer === "crop") return "crop"
  if (prefer === "fill") return "fill"
  const off = width / height / SLOT_RATIO[role]
  return off > CROP_TOLERANCE || off < 1 / CROP_TOLERANCE ? "fill" : "crop"
}

export type Processed = {
  width: number
  height: number
  fit: Fit
  dominantColor: string
  /** Tiny blurred WebP data URI (< 1 KB) shown while the real image loads. */
  placeholder: string
}

export function cachePath(cacheKey: string, size: ArtworkSize): string {
  return path.join(artworkDir(), `${cacheKey}-${size}.v${CACHE_VERSION}.webp`)
}

function legacyCachePath(cacheKey: string, size: ArtworkSize): string {
  return path.join(artworkDir(), `${cacheKey}-${size}.webp`)
}

/**
 * The best cached file for display: the current version, else the previous version (shown until
 * the next sync/fetch rebuilds it at the new quality), else null.
 */
export function existingCachePath(cacheKey: string, size: ArtworkSize): string | null {
  const current = cachePath(cacheKey, size)
  if (existsSync(current)) return current
  const legacy = legacyCachePath(cacheKey, size)
  return existsSync(legacy) ? legacy : null
}

function hex(n: number): string {
  return Math.round(n).toString(16).padStart(2, "0")
}

/**
 * Resizes `input` (file path or bytes) to both sizes of `role` and writes them to the cache.
 * Posters are cropped with sharp's "attention" strategy so a 16:9 video frame keeps its subject.
 */
/** `prefer`: force a fit (video frames are always cropped: a small 16:9 picture inside a poster looks worse). */
export async function processImage(input: string | Uint8Array, role: ArtworkRole, cacheKey: string, prefer?: Fit): Promise<Processed> {
  await mkdir(artworkDir(), { recursive: true })
  const source = sharp(input, { failOn: "error" }).rotate()
  const meta = await source.metadata()
  if (!meta.width || !meta.height) throw new Error("Not an image")
  // EXIF-rotated images swap their sides.
  const [srcW, srcH] = (meta.orientation ?? 1) >= 5 ? [meta.height, meta.width] : [meta.width, meta.height]
  const fit = fitFor(role, srcW, srcH, prefer)

  for (const size of ["sm", "lg"] as const) {
    const { width, height } = SIZES[role][size]
    const target = cachePath(cacheKey, size)
    const tmp = `${target}.tmp`
    const webp = { quality: size === "sm" ? 82 : 90, alphaQuality: 95, smartSubsample: true, effort: 5 }
    if (fit === "fill") {
      // The whole image, as large as fits, centred on a blurred and darkened copy of itself.
      const [backdrop, front] = await Promise.all([
        source.clone().resize({ width, height, fit: "cover" }).blur(Math.max(20, Math.round(width / 25))).modulate({ brightness: 0.55 }).toBuffer(),
        source.clone().resize({ width, height, fit: "inside" }).toBuffer(),
      ])
      await sharp(backdrop).composite([{ input: front, gravity: "centre" }]).webp(webp).toFile(tmp)
    } else {
      await source
        .clone()
        // Never upscale: a small source stays small rather than being stretched soft.
        .resize({ width, height, fit: role === "logo" ? "inside" : "cover", position: role === "poster" ? sharp.strategy.attention : "centre", withoutEnlargement: true })
        .webp(webp)
        .toFile(tmp)
    }
    await rename(tmp, target)
  }

  const stats = await source.clone().stats()
  const placeholderBuf = await source
    .clone()
    .resize({ width: 16, height: role === "poster" ? 24 : 9, fit: "cover" })
    .blur(1)
    .webp({ quality: 40 })
    .toBuffer()

  return {
    width: srcW,
    height: srcH,
    fit,
    dominantColor: `#${hex(stats.dominant.r)}${hex(stats.dominant.g)}${hex(stats.dominant.b)}`,
    placeholder: `data:image/webp;base64,${placeholderBuf.toString("base64")}`,
  }
}

/** How "interesting" a frame is: penalizes near-black/near-white and flat frames (title cards, fades). */
export async function frameScore(file: string): Promise<number> {
  const stats = await sharp(file).stats()
  const [r, g, b] = stats.channels
  const luminance = 0.2126 * r.mean + 0.7152 * g.mean + 0.0722 * b.mean
  const exposure = luminance < 25 || luminance > 235 ? 0.1 : 1
  return stats.entropy * exposure
}

/** The untouched image you supplied, kept so it can be cropped again for another use (poster ↔ backdrop). */
function originalPath(cacheKey: string): string {
  return path.join(artworkDir(), `${cacheKey}-original`)
}

export async function saveOriginal(cacheKey: string, bytes: Uint8Array): Promise<void> {
  await mkdir(artworkDir(), { recursive: true })
  await writeFile(originalPath(cacheKey), bytes)
}

export async function hasOriginal(cacheKey: string): Promise<boolean> {
  try {
    await access(originalPath(cacheKey))
    return true
  } catch {
    return false
  }
}

/** Best source to re-crop from: the original if kept, else the largest cached size. */
export async function readArtworkSource(cacheKey: string): Promise<Uint8Array | null> {
  for (const file of [originalPath(cacheKey), cachePath(cacheKey, "lg")]) {
    try {
      return new Uint8Array(await readFile(file))
    } catch {
      // try the next one
    }
  }
  return null
}

export async function removeCached(cacheKey: string): Promise<void> {
  await Promise.all([
    ...(["sm", "lg"] as const).flatMap((s) => [rm(cachePath(cacheKey, s), { force: true }), rm(legacyCachePath(cacheKey, s), { force: true })]),
    rm(originalPath(cacheKey), { force: true }),
  ])
}
