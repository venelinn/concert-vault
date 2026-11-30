// Video metadata via ffprobe (research R3, amended). ffprobe reads only the container header
// (≈0.2 s even for 20 GB MKVs), whereas a JS tag parser may scan deep into the file. Read-only.

import type { Chapter } from "../setlist.ts"
import { execFile } from "node:child_process"
import { promisify } from "node:util"
import { makeDate } from "../parse/date.ts"
import { EMPTY_QUALITY, qualityFromProbe, type FileQuality } from "./quality.ts"

const run = promisify(execFile)

export type ProbeInfo = { artist: string | null; date: string | null; durationSeconds: number | null; quality: FileQuality }

const EMPTY: ProbeInfo = { artist: null, date: null, durationSeconds: null, quality: EMPTY_QUALITY }

let available: boolean | undefined

export async function hasFfprobe(): Promise<boolean> {
  if (available === undefined) {
    try {
      await run("ffprobe", ["-version"], { timeout: 5000 })
      available = true
    } catch {
      available = false
    }
  }
  return available
}

function tag(tags: Record<string, string> | undefined, ...names: string[]): string | null {
  if (!tags) return null
  const lower = Object.fromEntries(Object.entries(tags).map(([k, v]) => [k.toLowerCase(), v]))
  for (const n of names) {
    const v = lower[n]?.trim()
    if (v) return v
  }
  return null
}

/** Parses `ffprobe -of json -show_entries format=duration:format_tags` output. */
/** ffprobe `-show_chapters` entries → chapters (title from the `title` tag, empty → null). */
function parseChapters(raw: { start_time?: string; end_time?: string; tags?: Record<string, string> }[] | undefined): Chapter[] {
  return (raw ?? [])
    .map((c) => ({ start: Number(c.start_time), end: c.end_time !== undefined ? Number(c.end_time) : null, title: tag(c.tags, "title")?.trim() || null }))
    .filter((c) => Number.isFinite(c.start))
    .slice(0, 200)
}

export function parseProbeOutput(json: string): ProbeInfo {
  try {
    const data = JSON.parse(json) as Parameters<typeof qualityFromProbe>[0] & {
      format?: { duration?: string; bit_rate?: string; tags?: Record<string, string> }
      chapters?: { start_time?: string; end_time?: string; tags?: Record<string, string> }[]
    }
    const duration = Number(data.format?.duration)
    // Only explicit date tags; creation_time is the encode time, not the concert date.
    const rawDate = tag(data.format?.tags, "date", "date_recorded", "year")
    const m = rawDate ? /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?/.exec(rawDate) : null
    return {
      artist: tag(data.format?.tags, "album_artist", "artist", "performer"),
      date: m ? makeDate(Number(m[1]), m[2] ? Number(m[2]) : undefined, m[3] ? Number(m[3]) : undefined) : null,
      durationSeconds: Number.isFinite(duration) && duration > 0 ? duration : null,
      quality: { ...qualityFromProbe(data), chapters: parseChapters(data.chapters) },
    }
  } catch {
    return EMPTY
  }
}

/** Header-only probe of one video file. Returns empty info if ffprobe is missing, slow or fails. */
export async function probeVideo(absPath: string, timeoutMs = 20_000): Promise<ProbeInfo> {
  if (!(await hasFfprobe())) return EMPTY
  try {
    const { stdout } = await run(
      "ffprobe",
      [
        "-v",
        "error",
        "-show_entries",
        "stream=codec_type,codec_name,profile,codec_tag_string,width,height,pix_fmt,color_transfer,r_frame_rate,channels,sample_rate,bits_per_raw_sample:stream_disposition=attached_pic:stream_side_data=side_data_type:format=duration,bit_rate:format_tags",
        "-show_chapters",
        "-of",
        "json",
        absPath,
      ],
      { timeout: timeoutMs, maxBuffer: 1024 * 1024 },
    )
    return parseProbeOutput(stdout)
  } catch {
    return EMPTY
  }
}
