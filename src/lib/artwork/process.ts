// Image processing with sharp (research R11, FR-034, FR-043). Writes ONLY into the artwork cache
// inside the data directory — never next to the owner's media (Principle IV).

import { existsSync } from "node:fs"
import { access, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import sharp, { type Sharp } from "sharp"
import { artworkDir } from "../db/connection.ts"

export type ArtworkRole = "poster" | "backdrop" | "logo"
/** Every shape the cache makes: the artwork roles plus a band member's square portrait (spec 017 M6). */
export type ImageShape = ArtworkRole | "portrait"
export type ArtworkSize = "sm" | "lg"

/** Output sizes per role: sm for grids/cards, lg for hero/detail (sharp on Retina screens). */
export const SIZES: Record<ImageShape, Record<ArtworkSize, { width: number; height: number }>> = {
  poster: { sm: { width: 400, height: 600 }, lg: { width: 1000, height: 1500 } },
  backdrop: { sm: { width: 1280, height: 720 }, lg: { width: 2560, height: 1440 } },
  logo: { sm: { width: 400, height: 200 }, lg: { width: 1000, height: 500 } },
  /** A band member's round photo (spec 017 M6): web rows use sm, the TV lg. */
  portrait: { sm: { width: 240, height: 240 }, lg: { width: 480, height: 480 } },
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
const SLOT_RATIO: Record<ImageShape, number> = { poster: 2 / 3, backdrop: 16 / 9, logo: 2, portrait: 1 }
/** How far a source's shape may be from the slot's and still be cropped (×/÷). A square in a 2:3 poster is 1.5 off → fill; a 4:3 frame in 16:9 is 1.33 → crop. */
const CROP_TOLERANCE = 1.35

export function fitFor(role: ImageShape, width: number, height: number, prefer?: Fit): Fit {
  if (role === "logo" || role === "portrait" || prefer === "crop") return "crop"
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

/** Black bars around a picture, as fractions of each side (0 = none). */
export type Bars = { top: number; bottom: number; left: number; right: number }

/** A line counts as bar when at most 1% of its pixels are brighter than this (0–255). */
const BAR_LUMA = 32

/**
 * Letterbox (top and bottom) or pillarbox (left and right) bars in a greyscale picture, or null.
 * Bars come in pairs of about the same size, so one dark edge of a dark concert photo isn't cut.
 */
export function findBars(gray: Uint8Array, width: number, height: number): Bars | null {
  const dark = (count: number, total: number) => count <= Math.max(1, Math.floor(total * 0.01))
  const rowDark = (y: number) => {
    let bright = 0
    for (let x = 0; x < width; x++) if (gray[y * width + x] > BAR_LUMA) bright++
    return dark(bright, width)
  }
  const colDark = (x: number) => {
    let bright = 0
    for (let y = 0; y < height; y++) if (gray[y * width + x] > BAR_LUMA) bright++
    return dark(bright, height)
  }
  const run = (n: number, isDark: (i: number) => boolean) => {
    let i = 0
    while (i < n && isDark(i)) i++
    return i
  }
  const pair = (a: number, b: number, n: number) => {
    const min = Math.max(2, Math.round(n * 0.03))
    if (a < min || b < min) return [0, 0]
    if (Math.abs(a - b) > Math.max(2, 0.25 * Math.max(a, b))) return [0, 0]
    if (n - a - b < n * 0.5) return [0, 0]
    return [a / n, b / n]
  }
  const [top, bottom] = pair(run(height, rowDark), run(height, (i) => rowDark(height - 1 - i)), height)
  const [left, right] = pair(run(width, colDark), run(width, (i) => colDark(width - 1 - i)), width)
  return top || bottom || left || right ? { top, bottom, left, right } : null
}

/** [source] with letterbox bars (top and bottom) cut off. */
async function withoutBars(source: Sharp, width: number, height: number): Promise<{ image: Sharp; width: number; height: number }> {
  const sample = Math.min(320, width)
  const { data, info } = await source.clone().greyscale().resize({ width: sample }).raw().toBuffer({ resolveWithObject: true })
  const bars = findBars(new Uint8Array(data), info.width, info.height)
  if (!bars) return { image: source, width, height }
  // One sampled line further in, so no grey edge of the bar stays.
  const inset = (fraction: number, side: number, sampled: number) => (fraction ? Math.ceil((fraction + 1 / sampled) * side) : 0)
  const top = inset(bars.top, height, info.height)
  const bottom = inset(bars.bottom, height, info.height)
  if (!top && !bottom) return { image: source, width, height }
  const left = 0
  const right = 0
  const box = { left, top, width: width - left - right, height: height - top - bottom }
  // Rotated first (EXIF), then cut: extract works on the stored pixels otherwise.
  const upright = await source.clone().png().toBuffer()
  return { image: sharp(upright).extract(box), width: box.width, height: box.height }
}

/** A pixel counts as part of a logo when its alpha is above this (0–255): faint glow and shadow edges don't. */
const LOGO_ALPHA = 24

/**
 * The box around the visible pixels of a transparent image (alpha channel, one byte per pixel), or
 * null when nothing is visible. fanart.tv logos sit on a fixed 800×310 canvas, often with a third of
 * it empty on each side, which pushed the band name in from the edge it is aligned to.
 */
export function visibleBox(alpha: Uint8Array, width: number, height: number): { left: number; top: number; width: number; height: number } | null {
  let x0 = width
  let y0 = height
  let x1 = -1
  let y1 = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (alpha[y * width + x] <= LOGO_ALPHA) continue
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
    }
  }
  return x1 < 0 ? null : { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 }
}

/** [source] with its empty transparent margins cut off (logos only). */
async function withoutMargins(source: Sharp, width: number, height: number): Promise<{ image: Sharp; width: number; height: number }> {
  // Rotated first (EXIF), then measured and cut on the same upright pixels.
  const upright = await source.clone().ensureAlpha().png().toBuffer()
  const { data, info } = await sharp(upright).extractChannel("alpha").raw().toBuffer({ resolveWithObject: true })
  const box = visibleBox(new Uint8Array(data), info.width, info.height)
  if (!box || (box.width === info.width && box.height === info.height)) return { image: source, width, height }
  return { image: sharp(upright).extract(box), width: box.width, height: box.height }
}

/**
 * Resizes `input` (file path or bytes) to both sizes of `role` and writes them to the cache.
 * Posters are cropped with sharp's "attention" strategy so a 16:9 video frame keeps its subject.
 */
/** `prefer`: force a fit (video frames are always cropped: a small 16:9 picture inside a poster looks worse). */
export async function processImage(input: string | Uint8Array, role: ImageShape, cacheKey: string, prefer?: Fit): Promise<Processed> {
  await mkdir(artworkDir(), { recursive: true })
  const rotated = sharp(input, { failOn: "error" }).rotate()
  const meta = await rotated.metadata()
  if (!meta.width || !meta.height) throw new Error("Not an image")
  // EXIF-rotated images swap their sides.
  const [rotW, rotH] = (meta.orientation ?? 1) >= 5 ? [meta.height, meta.width] : [meta.width, meta.height]
  // Letterboxed backdrops (film stills, video frames) lose their black bars, so the picture reaches the
  // top of the screen. Posters keep theirs (often part of the design), and side bars stay (cutting a
  // 4:3 picture to 16:9 loses a quarter of it). Logos lose their empty transparent margins.
  const { image: source, width: srcW, height: srcH } =
    role === "backdrop" ? await withoutBars(rotated, rotW, rotH) : role === "logo" ? await withoutMargins(rotated, rotW, rotH) : { image: rotated, width: rotW, height: rotH }
  const fit = fitFor(role, srcW, srcH, prefer)
  // A tall portrait (spec 017) keeps its top: the face is near the top of nearly every Commons portrait,
  // and an attention crop tends to land on hands or a microphone. Wide ones keep the attention crop.
  const cropped = () =>
    role === "portrait" && srcH > srcW ? source.clone().extract({ left: 0, top: Math.min(srcH - srcW, Math.round(srcH * 0.04)), width: srcW, height: srcW }) : source.clone()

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
      await cropped()
        // Never upscale: a small source stays small rather than being stretched soft.
        .resize({ width, height, fit: role === "logo" ? "inside" : "cover", position: role === "poster" || role === "portrait" ? sharp.strategy.attention : "centre", withoutEnlargement: true })
        .webp(webp)
        .toFile(tmp)
    }
    await rename(tmp, target)
  }

  const stats = await source.clone().stats()
  const placeholderBuf = await source
    .clone()
    .resize({ width: 16, height: role === "poster" ? 24 : role === "portrait" ? 16 : 9, fit: "cover" })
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
