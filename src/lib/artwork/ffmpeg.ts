// Video-frame artwork via the system ffmpeg (research R11). Optional: when ffmpeg is missing, video
// concerts fall back to the next artwork source. Frames are written to a temp dir inside the data
// directory, never next to the media.

import { execFile } from "node:child_process"
import { mkdtemp, rm } from "node:fs/promises"
import path from "node:path"
import { promisify } from "node:util"
import { dataDir } from "../db/connection.ts"
import { frameScore } from "./process.ts"

const run = promisify(execFile)

let status: { available: boolean; version?: string } | undefined

export async function ffmpegStatus(): Promise<{ available: boolean; version?: string }> {
  if (!status) {
    try {
      const { stdout } = await run("ffmpeg", ["-version"], { timeout: 5000 })
      status = { available: true, version: /ffmpeg version (\S+)/.exec(stdout)?.[1] }
    } catch {
      status = { available: false }
    }
  }
  return status
}

/** Positions (as fractions of the duration) tried for a representative frame. */
const POSITIONS = [0.2, 0.45, 0.7]

/**
 * Grabs a few frames (fast input seeking, ~0.5 s each even on 20 GB MKVs), keeps the most
 * interesting one, and passes its path to `onFrame` before cleaning up.
 */
export async function withBestFrame<T>(
  videoPath: string,
  durationSeconds: number | null,
  onFrame: (framePath: string) => Promise<T>,
): Promise<T | null> {
  if (!(await ffmpegStatus()).available) return null
  const dir = await mkdtemp(path.join(dataDir(), "frames-"))
  try {
    const duration = durationSeconds && durationSeconds > 10 ? durationSeconds : 600
    let best: { file: string; score: number } | null = null
    for (const [i, fraction] of POSITIONS.entries()) {
      const file = path.join(dir, `f${i}.jpg`)
      try {
        await run(
          "ffmpeg",
          ["-v", "error", "-y", "-ss", String(Math.floor(duration * fraction)), "-i", videoPath, "-frames:v", "1", "-q:v", "2", file],
          { timeout: 30_000 },
        )
        const score = await frameScore(file)
        if (!best || score > best.score) best = { file, score }
      } catch {
        // Seek past the end or unreadable stream: try the next position.
      }
    }
    return best ? await onFrame(best.file) : null
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
