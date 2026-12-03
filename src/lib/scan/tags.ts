// Reads a concert's media metadata with one read per file (research R3, amended):
//   audio → music-metadata (tags, embedded cover, header duration)
//   video → ffprobe (header only; never the JS parser, which can scan multi-GB files)
// All reads go through a shared limiter so an external drive never gets more than a few at once.

import { readFile } from "node:fs/promises"
import path from "node:path"
import { parseFile } from "music-metadata"
import { isValidConcertDate, makeDate } from "../parse/date.ts"
import { parseName } from "../parse/name.ts"
import { withTimeout, type Limiter } from "./limit.ts"
import { classify } from "./media-types.ts"
import { probeVideo } from "./probe.ts"
import { namedChapters, parseOgmChapters, usableChapters } from "../setlist.ts"
import { EMPTY_QUALITY, qualityFromAudioFormat, type FileQuality } from "./quality.ts"

export type TagInfo = {
  artist: string | null
  date: string | null
  venue: string | null
  city: string | null
  picture: { data: Uint8Array; format: string } | null
}

export type MediaRead = { tags: TagInfo; durations: (number | null)[]; qualities: FileQuality[] }

const AUDIO_TIMEOUT_MS = 15_000
const TAG_FILES = 3

/** Chapter titles from "<video stem>.chapters.txt" beside the video (Save to folder writes it; Kodi
 *  and mpv read it) win when the file's own chapters have no real names. Read-only. */
async function withChapterFile(file: string, duration: number | null, quality: FileQuality): Promise<FileQuality> {
  if (quality.chapters && namedChapters({ chapters: quality.chapters })) return quality
  const text = await readFile(file.replace(/\.[^./]+$/, "") + ".chapters.txt", "utf8").catch(() => null)
  const chapters = text ? usableChapters(parseOgmChapters(text, duration)) : null
  return chapters ? { ...quality, chapters } : quality
}

function tagDate(date: string | undefined, year: number | undefined): string | null {
  if (date) {
    const m = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?/.exec(date)
    if (m) {
      const value = makeDate(Number(m[1]), m[2] ? Number(m[2]) : undefined, m[3] ? Number(m[3]) : undefined)
      if (value) return value
    }
  }
  return year ? makeDate(year) : null
}

type AudioRead = { duration: number | null; quality: FileQuality; tags: Omit<TagInfo, "picture">; picture: TagInfo["picture"] }

async function readAudio(file: string, withTags: boolean): Promise<AudioRead | null> {
  const { common, format } = await parseFile(file, { duration: false, skipCovers: !withTags })
  const duration = typeof format.duration === "number" && Number.isFinite(format.duration) ? format.duration : null
  const quality = qualityFromAudioFormat(format)
  if (!withTags) return { duration, quality, tags: { artist: null, date: null, venue: null, city: null }, picture: null }
  let venue: string | null = null
  let city: string | null = null
  if (common.album) {
    // Taper albums often read "1997-06-28 Glastonbury, Pilton"; only trust them when they carry a date.
    const fromAlbum = parseName(common.album)
    if (fromAlbum.date) {
      venue = fromAlbum.venue
      city = fromAlbum.city
    }
  }
  const pic = common.picture?.[0]
  return {
    duration,
    quality,
    tags: {
      artist: common.albumArtist?.trim() || common.artist?.trim() || null,
      date: tagDate(common.date, common.year),
      venue,
      city,
    },
    picture: pic?.data?.length ? { data: pic.data, format: pic.format } : null,
  }
}

/** Reads every media file of a concert once; tags come from the first few files. */
export async function readConcertMedia(absPaths: string[], limit: Limiter): Promise<MediaRead> {
  const tags: TagInfo = { artist: null, date: null, venue: null, city: null, picture: null }
  const reads = await Promise.all(
    absPaths.map((file, index) =>
      limit(async () => {
        const kind = classify(path.basename(file))
        if (kind === "video") {
          const info = await probeVideo(file)
          return {
            duration: info.durationSeconds,
            quality: await withChapterFile(file, info.durationSeconds, info.quality),
            tags: { artist: info.artist, date: info.date, venue: null, city: null },
            picture: null,
          }
        }
        return withTimeout(readAudio(file, index < TAG_FILES).catch(() => null), AUDIO_TIMEOUT_MS, null)
      }),
    ),
  )
  for (const r of reads.slice(0, TAG_FILES)) {
    if (!r) continue
    tags.artist ??= r.tags.artist
    tags.date ??= r.tags.date
    tags.venue ??= r.tags.venue
    tags.city ??= r.tags.city
    tags.picture ??= r.picture
  }
  if (tags.date && !isValidConcertDate(tags.date)) tags.date = null
  return { tags, durations: reads.map((r) => r?.duration ?? null), qualities: reads.map((r) => r?.quality ?? EMPTY_QUALITY) }
}
