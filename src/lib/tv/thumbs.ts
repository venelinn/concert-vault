// Chapter previews for the TV setlist (spec 002): one small video frame per song, grabbed with the
// system ffmpeg and cached inside the data directory. Media files are only read (constitution IV).

import { execFile } from "node:child_process"
import { mkdir, rename, rm, stat } from "node:fs/promises"
import path from "node:path"
import { promisify } from "node:util"
import { ffmpegStatus } from "../artwork/ffmpeg.ts"
import { dataDir } from "../db/connection.ts"

const run = promisify(execFile)

/** Width of a preview in pixels (height follows the video's shape). */
export const THUMB_WIDTH = 320
/** Longest concert position a preview may ask for (24 h). */
export const MAX_THUMB_SECOND = 86_400

export function thumbsDir(): string {
  return path.join(dataDir(), "thumbs")
}

export function thumbPath(fileId: string, second: number): string {
  return path.join(thumbsDir(), fileId, `${second}.jpg`)
}

/** A whole second in range, or null (from the `t` query parameter). */
export function parseThumbSecond(value: string | null): number | null {
  if (value === null || !/^\d{1,5}$/.test(value)) return null
  const n = Number(value)
  return n <= MAX_THUMB_SECOND ? n : null
}

// One ffmpeg at a time: opening the setlist asks for a dozen frames at once, and each grab reads
// from the media drive. Shared through globalThis so dev reloads keep a single queue.
const queue = globalThis as typeof globalThis & { __cvThumbQueue?: Promise<unknown> }

function serially<T>(task: () => Promise<T>): Promise<T> {
  const next = (queue.__cvThumbQueue ?? Promise.resolve()).then(task, task)
  queue.__cvThumbQueue = next.catch(() => undefined)
  return next
}

/**
 * The cached preview of [videoPath] at [second], made on first request. Null when ffmpeg is missing
 * or there's no frame there (audio-only file, past the end).
 */
export async function chapterThumb(videoPath: string, fileId: string, second: number): Promise<string | null> {
  const out = thumbPath(fileId, second)
  if (await exists(out)) return out
  if (!(await ffmpegStatus()).available) return null
  return serially(async () => {
    if (await exists(out)) return out
    await mkdir(path.dirname(out), { recursive: true })
    const tmp = `${out}.${process.pid}.tmp.jpg`
    try {
      await run(
        "ffmpeg",
        ["-v", "error", "-y", "-ss", String(second), "-i", videoPath, "-frames:v", "1", "-vf", `scale=${THUMB_WIDTH}:-2`, "-q:v", "5", tmp],
        { timeout: 20_000 },
      )
      if (!(await exists(tmp))) return null
      await rename(tmp, out)
      return out
    } catch {
      return null
    } finally {
      await rm(tmp, { force: true })
    }
  })
}

async function exists(file: string): Promise<boolean> {
  try {
    return (await stat(file)).size > 0
  } catch {
    return false
  }
}
