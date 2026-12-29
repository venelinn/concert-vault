// Catalog data → TV API shapes (specs/002-google-tv-app/contracts/tv-api.md). Pure functions.
// Privacy (FR-010, constitution I): nothing here may carry file paths, source ids/names or notes —
// every output field is listed explicitly, never spread from a row.

import { stripArtistPrefix } from "../slug.ts"
import type { ArtworkView } from "../artwork/repo.ts"
import type { MediaFileRow } from "../db/concerts.ts"
import { allChapters, namedChapters, trackTitle } from "../setlist.ts"
import type { CatalogItem } from "../db/queries.ts"
import { resolutionTier, type ResolutionTier } from "../resolution-tone.ts"
import type { MembersRowData } from "../members/view.ts"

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
  /** Subtitles the TV can show are in the main file (the "CC" label beside HD / SD). */
  subtitles: boolean
  /** The main file's sound, for the card's "DTS 5.1" (ffprobe codec name, channel count). */
  audioCodec: string | null
  audioChannels: number | null
  durationSeconds: number | null
  poster: string | null
  /** Wide image behind the focused concert (rows) or the page (details). */
  backdrop: string | null
  /** The band's transparent logo, if one was found online. */
  logo: string | null
  /** Main colour of the poster ("#2b3a55"), for tinting while images load. */
  color: string | null
  inMyList: boolean
  progress: TvProgress | null
}

export type PlayableFile = {
  id: string
  url: string
  durationSeconds: number | null
  /** The file's size, for the player's Info panel. */
  bytes: number | null
  container: string
  videoCodec: string | null
  audioCodec: string | null
  audioChannels: number | null
  /** The song, when the concert is one file per song; null for a single file. */
  title: string | null
  /** Songs inside the file (named chapters only; "Chapter 01"-style lists are left out). A documentary
   *  or film keeps every chapter; an unnamed one has an empty title (spec 014). */
  chapters: { start: number; title: string }[]
}

/** The art a summary shows; any of it may be missing. */
export type SummaryArt = { poster?: ArtworkView | null; backdrop?: ArtworkView | null; logo?: ArtworkView | null }

export type ConcertDetail = ConcertSummary & {
  plot: string | null
  formatLabel: string
  playlist: PlayableFile[]
  resume: { fileId: string; positionSeconds: number } | null
  /** Flagged on a TV for wrong chapters (spec 010); what older TVs read. */
  chaptersFlagged: boolean
  /** Why it is flagged on a TV ("chapters", "playback", "sound"…; empty = not flagged). */
  flags: string[]
  /** The concert's extras (FR-002 rule 3a), each played on its own; never part of [playlist]. */
  extras: PlayableFile[]
  /** A documentary or film (spec 013): its subtitles may come on by themselves (spec 014). */
  film: boolean
  /** A home video (spec 018): the TV keeps it out of Concerts, Home rows and Play next. */
  home: boolean
  /** The band's members for this concert (spec 017 contracts/members.md); null when there's no row. */
  members: TvMembers | null
}

/** A member tile on the TV (spec 017): `photo` is the 480 px portrait, `initials` / `tone` when there's none. */
export type TvMember = { id: string; name: string; roles: string[]; photo: string | null; initials: string; tone: number }

export type TvMembers = { kind: "lineup" | "current"; list: TvMember[]; more: number }

export function toTvMembers(data: (MembersRowData & { kind: "lineup" | "current" }) | null | undefined): TvMembers | null {
  if (!data || data.list.length === 0) return null
  return {
    kind: data.kind,
    list: data.list.map((m) => ({ id: m.id, name: m.name, roles: m.roles, photo: artUrl(m.photo, "lg"), initials: m.initials, tone: m.tone })),
    more: data.more,
  }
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

const CHANNEL_COUNT: Record<string, number> = { "7.1": 8, "5.1": 6, Stereo: 2, Mono: 1 }

export function toSummary(item: CatalogItem, art: SummaryArt = {}, viewing: ViewingData = {}): ConcertSummary {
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
    subtitles: item.quality?.subtitles === true,
    audioCodec: item.quality?.audioCodec ?? null,
    audioChannels: CHANNEL_COUNT[item.quality?.channels ?? ""] ?? null,
    durationSeconds: item.durationSeconds,
    poster: artUrl(art.poster, "sm"),
    // Cards are at most ~700 px wide on a 1080p TV: the 1280 px backdrop and 400 px logo are plenty
    // (the full-screen backdrop of a concert page is ConcertDetail's, below).
    backdrop: artUrl(art.backdrop, "sm"),
    logo: artUrl(art.logo, "sm"),
    color: art.poster?.dominantColor ?? null,
    inMyList: viewing.inMyList?.has(item.id) ?? false,
    progress: viewing.progress?.get(item.id) ?? null,
  }
}

export function toPlayableFile(f: MediaFileRow, oneOfMany = false, film = false): PlayableFile {
  // A concert lists only named chapters (its songs); a documentary keeps every chapter, an unnamed one
  // with an empty title that the TV numbers ("Chapter 3"), so its parts can still be jumped to.
  const named = namedChapters(f)
  return {
    id: f.id,
    url: `media/${f.id}`,
    durationSeconds: f.duration_seconds,
    bytes: f.bytes ?? null,
    container: f.format,
    videoCodec: f.video_codec,
    audioCodec: f.audio_codec,
    audioChannels: f.audio_channels,
    // A cleaned song name ("01. Lucky.flac" → "Lucky"), never the path (FR-010).
    title: oneOfMany ? trackTitle(f.rel_path) || null : null,
    chapters: named
      ? named.map((c) => ({ start: c.start, title: (c.title ?? "").trim() })).filter((c) => c.title)
      : film
        ? (allChapters(f) ?? []).map((c) => ({ start: c.start, title: c.title ?? "" }))
        : [],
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
  logo?: ArtworkView | null
  playlist: MediaFileRow[]
  viewing?: ViewingData
  resume?: { fileId: string; positionSeconds: number } | null
  chaptersFlagged?: boolean
  flags?: string[]
  extras?: MediaFileRow[]
  members?: (MembersRowData & { kind: "lineup" | "current" }) | null
}): ConcertDetail {
  const playlist = input.playlist.map((f) => toPlayableFile(f, input.playlist.length > 1, input.item.film))
  const summary = toSummary(input.item, { poster: input.poster, backdrop: input.backdrop, logo: input.logo }, input.viewing)
  return {
    ...summary,
    backdrop: artUrl(input.backdrop, "lg"),
    logo: artUrl(input.logo, "lg"),
    available: input.available,
    plot: input.plot,
    formatLabel: formatLabel(input.item.format, playlist[0]),
    playlist,
    resume: input.resume ?? null,
    chaptersFlagged: input.chaptersFlagged ?? false,
    flags: input.flags ?? [],
    // Each extra stands alone: titled by its own name ("Like A Prayer"), its chapters kept.
    extras: (input.extras ?? []).map((f) => toPlayableFile(f, true)),
    film: input.item.film,
    home: input.item.home,
    members: toTvMembers(input.members),
  }
}
