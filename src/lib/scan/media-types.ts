// File classification (FR-003) and artwork/disc-folder patterns (research R3, R11).

import path from "node:path"

export const AUDIO_EXTENSIONS = new Set(["flac", "mp3", "wav", "aac", "m4a", "ogg", "opus", "aiff", "aif", "ape", "wv", "shn"])
export const VIDEO_EXTENSIONS = new Set(["mkv", "mp4", "m4v", "avi", "vob", "mov", "ts", "m2ts", "webm"])
export const IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp"])

/** Disc sub-folders merged into their parent concert (FR-002 rule 3), incl. DVD (VIDEO_TS) and Blu-ray (BDMV) structures. */
export const DISC_FOLDER_RE = /^(?:(?:cd|disc|disk|dvd|set)\s*[-_]?\s*\d+|video_ts|bdmv)$/i

export type FileKind = "audio" | "video" | "image" | "nfo" | "other"

export function extensionOf(name: string): string {
  return path.extname(name).slice(1).toLowerCase()
}

export function classify(name: string): FileKind {
  const ext = extensionOf(name)
  if (AUDIO_EXTENSIONS.has(ext)) return "audio"
  if (VIDEO_EXTENSIONS.has(ext)) return "video"
  if (IMAGE_EXTENSIONS.has(ext)) return "image"
  if (ext === "nfo") return "nfo"
  return "other"
}

export function isMedia(name: string): boolean {
  const kind = classify(name)
  return kind === "audio" || kind === "video"
}

/** Raw disc structures, kept on disk as backups but never catalogued: Blu-ray (BDMV, its CERTIFICATE,
 *  MakeMKV's backup) and DVD (VIDEO_TS, AUDIO_TS). The playable copy is the .mkv beside them, if any. */
export const IGNORED_FOLDER_RE = /^(?:bdmv|certificate|makemkv|video_ts|audio_ts|samples?)$/i

export function isIgnoredFolder(name: string): boolean {
  return IGNORED_FOLDER_RE.test(name.trim())
}

/** A release's short preview clip ("sample.mkv", "show-sample.mkv"), skipped like a sample folder (spec 005). */
const SAMPLE_STEM_RE = /(?:^|[-_. ])sample$/i

/** A trailer clip ("trailer.mp4", "show-trailer.mkv"): an extra when its folder holds the show (spec 005). */
const TRAILER_STEM_RE = /(?:^|[-_. ])trailer$/i

const stemOf = (name: string) => name.replace(/\.[^.]+$/, "").trim()

export function isTrailerFile(name: string): boolean {
  return TRAILER_STEM_RE.test(stemOf(name))
}

/** Raw DVD video (VTS_01_1.VOB …), also when copied out of its VIDEO_TS folder, and sample clips. */
export function isIgnoredFile(name: string): boolean {
  return extensionOf(name) === "vob" || SAMPLE_STEM_RE.test(stemOf(name))
}

export function isDiscFolder(name: string): boolean {
  return DISC_FOLDER_RE.test(name.trim())
}

/** Folder-image ranking for posters: lower wins (R11). */
export function posterRank(fileName: string): number {
  const stem = path.parse(fileName).name.toLowerCase()
  if (/\bposter\b/.test(stem)) return 0
  if (/\bfolder\b/.test(stem)) return 1
  if (/\bcover\b/.test(stem)) return 2
  if (/\bfront\b/.test(stem)) return 3
  return 10
}

/** Folder-image ranking for backdrops: lower wins; null = not a named backdrop (R11). */
export function backdropRank(fileName: string): number | null {
  const stem = path.parse(fileName).name.toLowerCase()
  if (/\bbackdrop\b/.test(stem)) return 0
  if (/\bfanart\b/.test(stem)) return 1
  if (/\bbackground\b/.test(stem)) return 2
  return null
}
