// Backdrop size limits (spec 009), with no image library imported, so the browser can use them too
// (online images in Fix details are graded by size alone before they're downloaded for good).

import type { BackdropGrade } from "./backdrop-grade.ts"

/** Full HD (as `isAmbientBackdrop` counts it): below this a backdrop is soft on a TV. */
export const GOOD_WIDTH = 1900
export const GOOD_HEIGHT = 1000
/** Below this it is poor. Heights are after letterbox bars are cut, so a wide 1280 px still is ~530 high. */
export const MIN_WIDTH = 1280
export const MIN_HEIGHT = 500

/** A backdrop's grade from its size alone. */
export function sizeGrade(width: number, height: number): Exclude<BackdropGrade, "none"> {
  if (width < MIN_WIDTH || height < MIN_HEIGHT) return "poor"
  return width < GOOD_WIDTH || height < GOOD_HEIGHT ? "soft" : "good"
}
