// Concerts the owner joined into one (FR-024b): the scanner sees "Live in Wroclaw.m4v" and
// "Live in Wroclaw - Part 2.mp4" as two concerts, and "Circus Maximus BD1" / "BD2" as two folders.
// After recognition, each joined member's files are folded into its concert, as more of the show
// (role "part") or as its extras (role "extra"); the member is then no concert of its own. Only the
// concert's own images and .nfo count. A member whose concert isn't found this time stays its own
// concert, so nothing disappears when a folder is renamed. Pure: no filesystem access here.

import type { Candidate } from "./recognize.ts"

export type JoinRule = { concertRelPath: string; memberRelPath: string; role: "part" | "extra" }

export function foldJoins(candidates: Candidate[], joins: JoinRule[]): Candidate[] {
  if (joins.length === 0) return candidates
  const byPath = new Map(candidates.map((c) => [c.relPath, c]))
  const folded = new Map<string, Candidate>()
  const gone = new Set<string>()
  for (const j of joins) {
    const main = byPath.get(j.concertRelPath)
    const member = byPath.get(j.memberRelPath)
    if (!main || !member || j.memberRelPath === j.concertRelPath || gone.has(j.concertRelPath)) continue
    const into = folded.get(main.relPath) ?? { ...main, mediaFiles: [...main.mediaFiles], extraFiles: [...(main.extraFiles ?? [])] }
    if (j.role === "part") into.mediaFiles.push(...member.mediaFiles)
    else into.extraFiles!.push(...member.mediaFiles)
    into.extraFiles!.push(...(member.extraFiles ?? []))
    folded.set(main.relPath, into)
    gone.add(member.relPath)
  }
  return candidates
    .filter((c) => !gone.has(c.relPath))
    .map((c) => {
      const f = folded.get(c.relPath)
      if (!f) return c
      const { extraFiles, ...rest } = f
      return extraFiles && extraFiles.length > 0 ? { ...rest, extraFiles } : rest
    })
}
