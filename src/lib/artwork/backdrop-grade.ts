// Backdrop quality (spec 009): how good the picture behind a concert looks on a big screen. Pure:
// grades from what the artwork row stores (role, origin, size, fit) plus a measurement of the cached
// image (sharpness, brightness, side bars). No I/O, so `node --test` runs it directly.

import type { ArtworkOrigin, Role } from "./choose.ts"
import { findBars } from "./process.ts"
import { versionOf } from "./repo.ts"

export type BackdropGrade = "good" | "soft" | "poor" | "none"
export const BACKDROP_GRADES: readonly BackdropGrade[] = ["good", "soft", "poor", "none"]

/** Why a backdrop isn't good, worst first. */
export type BackdropReason = "missing" | "poster" | "fill" | "small" | "dark" | "bars" | "frame" | "blurry" | "medium"

/** A measurement of the cached image, stored in `artwork.backdrop_check`. */
export type BackdropCheck = {
  /** The image version (`versionOf(placeholder)`) it was measured on; a re-made image is measured again. */
  v: string
  /** Variance of the Laplacian on a 480 px wide greyscale copy, side bars left out. Low = soft. */
  sharpness: number
  /** Mean luma 0–255. */
  brightness: number
  /** Black bars left and right (a 4:3 picture in a 16:9 frame). */
  bars: boolean
}

export type BackdropCandidate = {
  role: Role
  origin: ArtworkOrigin
  width: number
  height: number
  fit: "crop" | "fill" | null
  /** Only when measured on the current version of the image. */
  check: BackdropCheck | null
}

/** Full HD (as `isAmbientBackdrop` counts it): below this a backdrop is soft on a TV. */
export const GOOD_WIDTH = 1900
export const GOOD_HEIGHT = 1000
/** Below this it is poor. Heights are after letterbox bars are cut, so a wide 1280 px still is ~530 high. */
export const MIN_WIDTH = 1280
export const MIN_HEIGHT = 500
/** Calibrated on the owner's library: title cards and black frames measure 0–1, dark but real photos 9 and up. */
export const DARK_BELOW = 6
/**
 * Calibrated on the owner's library: under 50 the pictures are visibly soft (upscaled stills, motion blur).
 * Clean studio portraits measure 60–130, so the cut-off is kept low, and blurry only makes a backdrop soft.
 */
export const BLURRY_BELOW = 50

export type Graded = { grade: BackdropGrade; reasons: BackdropReason[] }

const POOR: readonly BackdropReason[] = ["missing", "poster", "fill", "small", "dark", "bars"]

/** The grade of the image a concert shows as its backdrop (`null` = none at all, the generated poster). */
export function gradeBackdrop(a: BackdropCandidate | null | undefined): Graded {
  if (!a) return { grade: "none", reasons: ["missing"] }
  const reasons: BackdropReason[] = []
  // A poster standing in for a missing backdrop: cropped from a portrait picture, or placed on blur.
  if (a.role !== "backdrop") reasons.push("poster")
  else if (a.fit === "fill") reasons.push("fill")
  if (a.width < MIN_WIDTH || a.height < MIN_HEIGHT) reasons.push("small")
  if (a.check && a.check.brightness < DARK_BELOW) reasons.push("dark")
  if (a.check?.bars) reasons.push("bars")
  if (a.origin === "video_frame") reasons.push("frame")
  if (a.check && a.check.sharpness < BLURRY_BELOW) reasons.push("blurry")
  if (!reasons.includes("small") && (a.width < GOOD_WIDTH || a.height < GOOD_HEIGHT)) reasons.push("medium")
  if (reasons.length === 0) return { grade: "good", reasons }
  return { grade: reasons.some((r) => POOR.includes(r)) ? "poor" : "soft", reasons }
}

/** Grades an artwork row as a backdrop, with its measurement when that is of the current image. */
export function gradeArtwork(row: Omit<BackdropCandidate, "check"> & { placeholder: string; backdrop_check: unknown }): Graded {
  return gradeBackdrop({ ...row, check: currentCheck(row.backdrop_check, versionOf(row.placeholder)) })
}

/** What a picker shows on a backdrop choice: its grade and size. */
export type BackdropQuality = { grade: BackdropGrade; width: number; height: number }

export function backdropQuality(row: Parameters<typeof gradeArtwork>[0]): BackdropQuality {
  return { grade: gradeArtwork(row).grade, width: row.width, height: row.height }
}

const ORDER: Record<BackdropGrade, number> = { good: 0, soft: 1, poor: 2, none: 3 }

/** Sorts best grade first (stable: the order within a grade is kept). */
export function byGrade<T extends { grade: BackdropGrade }>(a: T, b: T): number {
  return ORDER[a.grade] - ORDER[b.grade]
}

/** The stored measurement, when it belongs to this version of the image. */
export function currentCheck(stored: unknown, version: string): BackdropCheck | null {
  const raw = typeof stored === "string" ? safeJson(stored) : stored
  if (!raw || typeof raw !== "object") return null
  const c = raw as Partial<BackdropCheck>
  if (c.v !== version || typeof c.sharpness !== "number" || typeof c.brightness !== "number") return null
  return { v: c.v, sharpness: c.sharpness, brightness: c.brightness, bars: c.bars === true }
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

/**
 * Measures a greyscale picture (one byte per pixel): mean brightness, side bars, and the variance of
 * the Laplacian (4-neighbour) inside the bars, so the black bars don't count as "flat".
 */
export function measureGray(gray: Uint8Array, width: number, height: number): Omit<BackdropCheck, "v"> {
  let sum = 0
  for (let i = 0; i < gray.length; i++) sum += gray[i]
  const bars = findBars(gray, width, height)
  const sideBars = Boolean(bars && (bars.left > 0 || bars.right > 0))
  const x0 = Math.max(1, Math.ceil((bars?.left ?? 0) * width) + 1)
  const x1 = Math.min(width - 1, width - Math.ceil((bars?.right ?? 0) * width) - 1)
  const y0 = Math.max(1, Math.ceil((bars?.top ?? 0) * height) + 1)
  const y1 = Math.min(height - 1, height - Math.ceil((bars?.bottom ?? 0) * height) - 1)
  let s = 0
  let s2 = 0
  let n = 0
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = y * width + x
      const l = 4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - width] - gray[i + width]
      s += l
      s2 += l * l
      n++
    }
  }
  const sharpness = n ? s2 / n - (s / n) ** 2 : 0
  return { sharpness: Math.round(sharpness), brightness: Math.round(gray.length ? sum / gray.length : 0), bars: sideBars }
}
