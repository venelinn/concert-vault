// Catalog data → TV API shapes (specs/002-google-tv-app/contracts/tv-api.md). Pure functions.
// Privacy (FR-010, constitution I): nothing here may carry file paths, source ids/names or notes —
// every output field is listed explicitly, never spread from a row.

import { stripArtistPrefix } from "../slug.ts"
import type { ArtworkView } from "../artwork/repo.ts"
import type { MediaFileRow } from "../db/concerts.ts"
import type { CatalogItem } from "../db/queries.ts"
import { resolutionTier, type ResolutionTier } from "../resolution-tone.ts"

export type TvProgress = { playedSeconds: number; durationSeconds: number | null; watched: boolean }

export type ConcertSummary = {
  id: string
  artist: string | null
  title: string | null
  date: string | null
  venue: string | null
  city: string | null
  mediaType: "audio" | "video"
  available: boolean
  quality: ResolutionTier | null
  durationSeconds: number | null
  poster: string | null
  /** Only filled on a concert's detail (and the featured concert); rows use posters. */
  backdrop: string | null
  inMyList: boolean
  progress: TvProgress | null
}

export type PlayableFile = {
  id: string
  url: string
  durationSeconds: number | null
  container: string
  videoCodec: string | null
  audioCodec: string | null
  audioChannels: number | null
}

export type ConcertDetail = ConcertSummary & {
  plot: string | null
  formatLabel: string
  playlist: PlayableFile[]
  resume: { fileId: string; positionSeconds: number } | null
}

/** Viewing data joined in by the caller (watch list and progress arrive with US2/US5). */
export type ViewingData = {
  inMyList?: ReadonlySet<string>
  progress?: ReadonlyMap<string, TvProgress>
}

/** Artwork URL relative to the API base; the version busts the TV's image cache when art changes. */
export function artUrl(view: ArtworkView | null | undefined, size: "sm" | "lg"): string | null {
  return view ? `art/${view.id}/${size}?v=${view.version}` : null
}

export function toSummary(item: CatalogItem, poster: ArtworkView | null | undefined, viewing: ViewingData = {}, backdrop: ArtworkView | null = null): ConcertSummary {
  return {
    id: item.id,
    artist: item.artist,
    // As on the web: "David Gilmour: Live at …" → "Live at …" (the artist is shown beside it).
    title: stripArtistPrefix(item.title, item.artist),
    date: item.date,
    venue: item.venue,
    city: item.city,
    mediaType: item.mediaType,
    available: item.status === "present",
    quality: resolutionTier(item.quality?.resolution) ?? null,
    durationSeconds: item.durationSeconds,
    poster: artUrl(poster, "sm"),
    backdrop: artUrl(backdrop, "lg"),
    inMyList: viewing.inMyList?.has(item.id) ?? false,
    progress: viewing.progress?.get(item.id) ?? null,
  }
}

export function toPlayableFile(f: MediaFileRow): PlayableFile {
  return {
    id: f.id,
    url: `media/${f.id}`,
    durationSeconds: f.duration_seconds,
    container: f.format,
    videoCodec: f.video_codec,
    audioCodec: f.audio_codec,
    audioChannels: f.audio_channels,
  }
}

const CODEC_LABELS: Record<string, string> = {
  h264: "H.264",
  hevc: "HEVC",
  mpeg2video: "MPEG-2",
  mpeg4: "MPEG-4",
  av1: "AV1",
  vp9: "VP9",
  aac: "AAC",
  ac3: "Dolby Digital",
  eac3: "Dolby Digital Plus",
  truehd: "Dolby TrueHD",
  dts: "DTS",
  flac: "FLAC",
  mp3: "MP3",
  mp2: "MP2",
  pcm_bluray: "PCM",
  pcm_s16le: "PCM",
  pcm_s24le: "PCM",
  alac: "ALAC",
  opus: "Opus",
  vorbis: "Vorbis",
}

const codecLabel = (codec: string | null) => (codec ? (CODEC_LABELS[codec] ?? codec.toUpperCase()) : null)

function channelsLabel(n: number | null): string | null {
  if (!n) return null
  if (n === 1) return "Mono"
  if (n === 2) return "Stereo"
  return `${n - 1}.1`
}

/** "MKV · H.264 · DTS 5.1", from the first file played. */
export function formatLabel(format: string, first: PlayableFile | undefined): string {
  const audio = [codecLabel(first?.audioCodec ?? null), channelsLabel(first?.audioChannels ?? null)].filter(Boolean).join(" ")
  return [format, codecLabel(first?.videoCodec ?? null), audio || null].filter(Boolean).join(" · ")
}

export function toDetail(input: {
  item: CatalogItem
  plot: string | null
  available: boolean
  poster: ArtworkView | null
  backdrop: ArtworkView | null
  playlist: MediaFileRow[]
  viewing?: ViewingData
  resume?: { fileId: string; positionSeconds: number } | null
}): ConcertDetail {
  const playlist = input.playlist.map(toPlayableFile)
  const summary = toSummary(input.item, input.poster, input.viewing, input.backdrop)
  return {
    ...summary,
    available: input.available,
    plot: input.plot,
    formatLabel: formatLabel(input.item.format, playlist[0]),
    playlist,
    resume: input.resume ?? null,
  }
}
