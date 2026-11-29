// Source folder validation and the overlap rule (FR-005, FR-006, research R2).
// Read-only: only stat / access / realpath.

import { constants } from "node:fs"
import { access, realpath, stat } from "node:fs/promises"
import path from "node:path"

export type PathCheck = { ok: true; path: string } | { ok: false; error: "notAbsolute" | "notFound" | "notDirectory" | "notReadable" }

/** Validates a folder and returns its resolved real path. */
export async function resolveSourcePath(input: string): Promise<PathCheck> {
  const trimmed = input.trim()
  if (!path.isAbsolute(trimmed)) return { ok: false, error: "notAbsolute" }
  let info
  try {
    info = await stat(trimmed)
  } catch {
    return { ok: false, error: "notFound" }
  }
  if (!info.isDirectory()) return { ok: false, error: "notDirectory" }
  try {
    await access(trimmed, constants.R_OK | constants.X_OK)
  } catch {
    return { ok: false, error: "notReadable" }
  }
  return { ok: true, path: await realpath(trimmed) }
}

function segments(p: string): string[] {
  return path.resolve(p).split(path.sep).filter(Boolean)
}

/** True when `a` equals, is inside, or contains `b`, comparing whole path segments. */
export function pathsOverlap(a: string, b: string): boolean {
  const sa = segments(a)
  const sb = segments(b)
  const n = Math.min(sa.length, sb.length)
  for (let i = 0; i < n; i++) if (sa[i] !== sb[i]) return false
  return true
}

export type SourceRef = { id: string; name: string; path: string }

/** Returns the first existing source that overlaps `candidate` (FR-006), ignoring `exceptId`. */
export function findOverlap(candidate: string, sources: SourceRef[], exceptId?: string): SourceRef | null {
  return sources.find((s) => s.id !== exceptId && pathsOverlap(candidate, s.path)) ?? null
}
