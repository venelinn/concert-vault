// Image processing with sharp (research R11, FR-034, FR-043). Writes ONLY into the artwork cache
// inside the data directory — never next to the owner's media (Principle IV).

import { existsSync } from "node:fs"
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises"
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

export type Processed = {
  width: number
  height: number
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
export async function processImage(input: string | Uint8Array, role: ArtworkRole, cacheKey: string): Promise<Processed> {
  await mkdir(artworkDir(), { recursive: true })
  const source = sharp(input, { failOn: "error" }).rotate()
  const meta = await source.metadata()
  if (!meta.width || !meta.height) throw new Error("Not an image")

  const fit = role === "logo" ? "inside" : "cover"
  for (const size of ["sm", "lg"] as const) {
    const { width, height } = SIZES[role][size]
    const target = cachePath(cacheKey, size)
    const tmp = `${target}.tmp`
    await source
      .clone()
      // Never upscale: a small source stays small rather than being stretched soft.
      .resize({ width, height, fit, position: role === "poster" ? sharp.strategy.attention : "centre", withoutEnlargement: true })
      .webp({ quality: size === "sm" ? 82 : 90, alphaQuality: 95, smartSubsample: true, effort: 5 })
      .toFile(tmp)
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
    width: meta.width,
    height: meta.height,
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
