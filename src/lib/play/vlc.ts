// "Play in VLC" (FR-069): hands a concert's files to the VLC app on this Mac. Read-only: nothing is
// written, nothing leaves the machine. Uses execFile (no shell), so paths are never interpreted.

import { execFile } from "node:child_process"
import { access } from "node:fs/promises"
import { homedir } from "node:os"
import path from "node:path"

const VLC_LOCATIONS = ["/Applications/VLC.app", path.join(homedir(), "Applications", "VLC.app")]

/** Where VLC is installed, or null (macOS only). */
export async function findVlc(): Promise<string | null> {
  if (process.platform !== "darwin") return null
  for (const app of VLC_LOCATIONS) {
    try {
      await access(app)
      return app
    } catch {
      // try the next location
    }
  }
  return null
}

export const BDMV = /^(.*?)\/BDMV\/STREAM\/[^/]+$/i

const noExtension = (p: string) => p.replace(/\.[^./]+$/, "")

/**
 * File-name order a person expects ("2. x" before "10. x"), read without the extension so a show and
 * its second part line up: "Live.m4v" before "Live - Part 2.mp4" (with it, " " sorts before ".").
 */
export const naturalCompare = (a: string, b: string) =>
  noExtension(a).localeCompare(noExtension(b), undefined, { numeric: true }) || a.localeCompare(b, undefined, { numeric: true })

/**
 * What to open, relative to the source root: a Blu-ray folder (the folder holding `BDMV`) is opened as
 * a disc; everything else is the concert's files in natural order, which VLC plays as a playlist.
 */
export function playTargets(files: { rel_path: string }[]): string[] {
  const discs = new Set<string>()
  const loose: string[] = []
  for (const f of files) {
    const disc = BDMV.exec(f.rel_path)
    if (disc) discs.add(disc[1])
    else loose.push(f.rel_path)
  }
  return [...[...discs].sort(naturalCompare), ...loose.sort(naturalCompare)]
}

/** Absolute paths for the targets, refusing anything that would resolve outside the source. */
export function absoluteTargets(sourceRoot: string, targets: string[]): string[] {
  const root = path.resolve(sourceRoot)
  return targets.map((t) => path.resolve(root, t)).filter((p) => p === root || p.startsWith(root + path.sep))
}

export function openInVlc(app: string, paths: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile("open", ["-a", app, ...paths], (error) => (error ? reject(error) : resolve()))
  })
}
