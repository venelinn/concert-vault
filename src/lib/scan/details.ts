// Resolves a recognized concert's scanned fields: tags first, then the name, then null (FR-004).

import type { ScannedFields } from "../db/concerts.ts"
import type { ParsedName } from "../parse/name.ts"
import type { NfoInfo } from "./nfo.ts"
import { classify, extensionOf } from "./media-types.ts"
import type { Candidate } from "./recognize.ts"
import type { TagInfo } from "./tags.ts"
import { EMPTY_QUALITY, summarizeQuality, type FileQuality } from "./quality.ts"

/** Prefer the more precise date when tag and name agree on the year (e.g. tag "1997" vs name "1997-06-28"). */
function pickDate(tag: string | null, name: string | null): string | null {
  if (tag && name && tag.slice(0, 4) === name.slice(0, 4)) return tag.length >= name.length ? tag : name
  return tag ?? name
}

/** Tag values that name the encoding software rather than a performer. */
const ENCODER_RE = /videoproc|handbrake|makemkv|mkvmerge|ffmpeg|lavf|converter|encoder|x26[45]/i

export type FileWithDuration = { rel_path: string; format: string; bytes: number; duration_seconds: number | null; quality: FileQuality }

export function resolveDetails(
  candidate: Candidate,
  parsed: ParsedName,
  tags: TagInfo,
  durations: (number | null)[],
  qualities: FileQuality[] = [],
  nfo: NfoInfo | null = null,
): { fields: ScannedFields; files: FileWithDuration[] } {
  const files: FileWithDuration[] = candidate.mediaFiles.map((f, i) => ({
    rel_path: f.relPath,
    format: extensionOf(f.name).toUpperCase(),
    bytes: f.size,
    duration_seconds: durations[i] ?? null,
    quality: qualities[i] ?? EMPTY_QUALITY,
  }))

  const bytesByFormat = new Map<string, number>()
  for (const f of files) bytesByFormat.set(f.format, (bytesByFormat.get(f.format) ?? 0) + f.bytes)
  const format = [...bytesByFormat.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "UNKNOWN"
  const mainFile = candidate.mediaFiles.find((f) => extensionOf(f.name).toUpperCase() === format)
  const mediaType = mainFile && classify(mainFile.name) === "video" ? "video" : "audio"

  const known = files.map((f) => f.duration_seconds).filter((d): d is number => d !== null)

  // Video containers often carry encoder junk in their tags ("VideoProc Converter AI"), and video
  // downloads are named deliberately, so for video the name wins and tags only fill gaps.
  const tagArtist = tags.artist && !ENCODER_RE.test(tags.artist) ? tags.artist : null
  const nameFirst = mediaType === "video"

  return {
    files,
    fields: {
      kind: candidate.kind,
      // A Kodi/Jellyfin NFO ranks above names and tags (FR-055).
      scanned_artist: nfo?.artist ?? (nameFirst ? (parsed.artist ?? tagArtist) : (tagArtist ?? parsed.artist)),
      scanned_date: nfo?.date ?? (nameFirst ? (parsed.date ?? tags.date) : pickDate(tags.date, parsed.date)),
      scanned_venue: nfo?.title ?? (nameFirst ? (parsed.venue ?? tags.venue) : (tags.venue ?? parsed.venue)),
      scanned_city: nameFirst ? (parsed.city ?? tags.city) : (tags.city ?? parsed.city),
      format,
      media_type: mediaType,
      total_bytes: files.reduce((sum, f) => sum + f.bytes, 0),
      duration_seconds: known.length > 0 ? Math.round(known.reduce((a, b) => a + b, 0) * 10) / 10 : null,
      quality: JSON.stringify(summarizeQuality(files)),
    },
  }
}
