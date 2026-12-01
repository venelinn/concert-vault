// HTTP byte ranges for streaming media to the TV (spec 002 FR-011, research T3). Only the single
// ranges a video player sends are supported; files are served unchanged.

export type ByteRange = { start: number; end: number } // inclusive
export type RangeResult = { kind: "full" } | { kind: "partial"; range: ByteRange } | { kind: "unsatisfiable" }

/** Interprets a `Range` header for a file of `size` bytes. Anything unparseable means the whole file. */
export function parseRange(header: string | null | undefined, size: number): RangeResult {
  if (!header) return { kind: "full" }
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (!m || (m[1] === "" && m[2] === "")) return { kind: "full" } // multi-range or malformed: ignore it
  if (size === 0) return { kind: "unsatisfiable" }
  if (m[1] === "") {
    // Suffix range: the last n bytes.
    const n = Number(m[2])
    if (n === 0) return { kind: "unsatisfiable" }
    return { kind: "partial", range: { start: Math.max(0, size - n), end: size - 1 } }
  }
  const start = Number(m[1])
  const end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1)
  if (start >= size || end < start) return { kind: "unsatisfiable" }
  return { kind: "partial", range: { start, end } }
}

const TYPES: Record<string, string> = {
  mkv: "video/x-matroska",
  mka: "audio/x-matroska",
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  m2ts: "video/mp2t",
  mts: "video/mp2t",
  ts: "video/mp2t",
  vob: "video/mpeg",
  mpg: "video/mpeg",
  mpeg: "video/mpeg",
  avi: "video/x-msvideo",
  webm: "video/webm",
  flac: "audio/flac",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  ogg: "audio/ogg",
  opus: "audio/ogg",
  wav: "audio/wav",
}

export function contentTypeFor(fileName: string): string {
  const ext = fileName.slice(fileName.lastIndexOf(".") + 1).toLowerCase()
  return TYPES[ext] ?? "application/octet-stream"
}
