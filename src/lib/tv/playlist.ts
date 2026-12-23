// What the TV plays for a concert (spec 002 FR-015, research T4): each Blu-ray folder contributes its
// main feature (the largest BDMV/STREAM file); all other files play in natural order.

import { BDMV, naturalCompare } from "../play/vlc.ts"

export function tvPlaylist<F extends { rel_path: string; bytes: number }>(files: F[]): F[] {
  const discs = new Map<string, F>()
  const loose: F[] = []
  for (const f of files) {
    const disc = BDMV.exec(f.rel_path)
    if (!disc) loose.push(f)
    else if ((discs.get(disc[1])?.bytes ?? -1) < f.bytes) discs.set(disc[1], f)
  }
  const discFiles = [...discs.entries()].sort(([a], [b]) => naturalCompare(a, b)).map(([, f]) => f)
  return [...discFiles, ...loose.sort((a, b) => naturalCompare(a.rel_path, b.rel_path))]
}

/**
 * Where to resume in [playlist]: the saved file and position, or, when that file is gone (a rescan or a
 * moved folder gave it a new id), the spot [playedSeconds] into the whole concert.
 */
export function placeResume(
  r: { fileId: string | null; positionSeconds: number; playedSeconds: number } | null,
  playlist: { id: string; durationSeconds: number | null }[],
): { fileId: string; positionSeconds: number } | null {
  if (!r || playlist.length === 0) return null
  if (r.fileId && playlist.some((f) => f.id === r.fileId)) return { fileId: r.fileId, positionSeconds: r.positionSeconds }
  let before = 0
  for (const [i, f] of playlist.entries()) {
    const d = f.durationSeconds
    if (d == null || i === playlist.length - 1 || r.playedSeconds < before + d) return { fileId: f.id, positionSeconds: Math.max(0, r.playedSeconds - before) }
    before += d
  }
  return null
}
