// Which backdrops are good enough for the TV screensaver (spec 008): a real backdrop picture, at
// least Full HD, filling the 16:9 frame. Video frames, posters standing in for a backdrop and square
// covers placed on a blurred copy of themselves ("fill") look soft on a big screen for minutes.

import { fitFor, type Fit } from "./process.ts"
import type { ArtworkOrigin, Role } from "./choose.ts"

export type AmbientCandidate = { role: Role; origin: ArtworkOrigin; width: number; height: number; fit: Fit | null }

/** Full HD, as `resolutionClass` counts it (source size after black bars are cropped). */
const MIN_WIDTH = 1900
const MIN_HEIGHT = 1000

export function isAmbientBackdrop(a: AmbientCandidate | null | undefined): boolean {
  if (!a || a.role !== "backdrop" || a.origin === "video_frame") return false
  if (a.width < MIN_WIDTH || a.height < MIN_HEIGHT) return false
  return (a.fit ?? fitFor("backdrop", a.width, a.height)) === "crop"
}

/** The artwork id in a TV artwork URL ("art/<id>/sm?v=…"), or null. */
export function artIdOf(url: string | null | undefined): string | null {
  return url ? (/^art\/([0-9a-f-]{36})\//.exec(url)?.[1] ?? null) : null
}
