// Technical quality per media file and per concert (FR-051, FR-052, research R16). Pure functions.

import type { Chapter } from "../setlist.ts"

export type FileQuality = {
  width: number | null
  height: number | null
  videoCodec: string | null
  videoBitDepth: number | null
  frameRate: number | null
  hdr: "HDR10" | "HLG" | "DV" | "DV+HDR10" | null
  audioCodec: string | null
  audioProfile: string | null
  audioChannels: number | null
  sampleRate: number | null
  bitDepth: number | null
  bitrate: number | null
  lossless: boolean
  /** Chapter marks read by the same probe (song titles in most concert MKV/MP4s); not a quality. */
  chapters?: Chapter[]
  /** Subtitle tracks the TV player can show (SUBTITLE_CODECS); undefined when not probed. */
  subtitles?: number
}

/** Subtitle formats the TV player shows (spec 014: text and Blu-ray / DVD / DVB pictures). */
export const SUBTITLE_CODECS = new Set(["subrip", "srt", "ass", "ssa", "webvtt", "mov_text", "hdmv_pgs_subtitle", "dvd_subtitle", "dvb_subtitle"])

export const EMPTY_QUALITY: FileQuality = {
  width: null,
  height: null,
  videoCodec: null,
  videoBitDepth: null,
  frameRate: null,
  hdr: null,
  audioCodec: null,
  audioProfile: null,
  audioChannels: null,
  sampleRate: null,
  bitDepth: null,
  bitrate: null,
  lossless: false,
}

type ProbeStream = {
  codec_type?: string
  codec_name?: string
  profile?: string
  codec_tag_string?: string
  width?: number
  height?: number
  pix_fmt?: string
  color_transfer?: string
  r_frame_rate?: string
  channels?: number
  sample_rate?: string
  bits_per_raw_sample?: string
  bit_rate?: string
  disposition?: { attached_pic?: number }
  side_data_list?: { side_data_type?: string }[]
}

const LOSSLESS_CODECS = /^(flac|alac|pcm_\w+|wavpack|ape|truehd|mlp|tak)$/i

function num(value: unknown): number | null {
  const n = typeof value === "string" ? Number(value) : typeof value === "number" ? value : NaN
  return Number.isFinite(n) && n > 0 ? n : null
}

function frameRate(r: string | undefined): number | null {
  if (!r) return null
  const [a, b] = r.split("/").map(Number)
  const v = b ? a / b : a
  return Number.isFinite(v) && v > 0 ? Math.round(v * 1000) / 1000 : null
}

function hdrOf(v: ProbeStream): FileQuality["hdr"] {
  const dv =
    /^dv(he|h1|av|a1)$/i.test(v.codec_tag_string ?? "") ||
    /dolby vision/i.test(v.profile ?? "") ||
    (v.side_data_list ?? []).some((s) => /dovi/i.test(s.side_data_type ?? ""))
  const pq = v.color_transfer === "smpte2084"
  if (dv) return pq ? "DV+HDR10" : "DV"
  if (pq) return "HDR10"
  if (v.color_transfer === "arib-std-b67") return "HLG"
  return null
}

/** Higher is better: Atmos > DTS:X > lossless > channel count. */
function audioScore(a: ProbeStream): number {
  const profile = a.profile ?? ""
  return (/atmos/i.test(profile) ? 1000 : 0) + (/dts:x/i.test(profile) ? 900 : 0) + (LOSSLESS_CODECS.test(a.codec_name ?? "") || /dts-hd ma/i.test(profile) ? 100 : 0) + (a.channels ?? 0) * 10
}

/** Quality from `ffprobe -show_streams -show_format -of json` output (video containers). */
export function qualityFromProbe(data: { streams?: ProbeStream[]; format?: { bit_rate?: string } }): FileQuality {
  const streams = data.streams ?? []
  const video = streams.find((s) => s.codec_type === "video" && !s.disposition?.attached_pic)
  const audio = streams.filter((s) => s.codec_type === "audio").sort((a, b) => audioScore(b) - audioScore(a))[0]
  const tenBit = video?.pix_fmt ? /p10|p12/.test(video.pix_fmt) : false
  return {
    width: num(video?.width),
    height: num(video?.height),
    videoCodec: video?.codec_name ?? null,
    videoBitDepth: num(video?.bits_per_raw_sample) ?? (video ? (tenBit ? 10 : 8) : null),
    frameRate: frameRate(video?.r_frame_rate),
    hdr: video ? hdrOf(video) : null,
    audioCodec: audio?.codec_name ?? null,
    audioProfile: audio?.profile && audio.profile !== "unknown" ? audio.profile : null,
    audioChannels: num(audio?.channels),
    sampleRate: num(audio?.sample_rate),
    bitDepth: num(audio?.bits_per_raw_sample),
    bitrate: num(data.format?.bit_rate),
    lossless: audio ? LOSSLESS_CODECS.test(audio.codec_name ?? "") || /dts-hd ma/i.test(audio.profile ?? "") : false,
    subtitles: streams.filter((s) => s.codec_type === "subtitle" && SUBTITLE_CODECS.has(s.codec_name ?? "")).length,
  }
}

/** Quality from music-metadata's `format` (audio files). */
export function qualityFromAudioFormat(format: {
  codec?: string
  lossless?: boolean
  bitsPerSample?: number
  sampleRate?: number
  numberOfChannels?: number
  bitrate?: number
}): FileQuality {
  return {
    ...EMPTY_QUALITY,
    audioCodec: format.codec?.toLowerCase() ?? null,
    audioChannels: num(format.numberOfChannels),
    sampleRate: num(format.sampleRate),
    bitDepth: num(format.bitsPerSample),
    bitrate: num(format.bitrate) ? Math.round(format.bitrate as number) : null,
    lossless: Boolean(format.lossless),
  }
}

export type ConcertQuality = {
  resolution: "4K" | "Full HD" | "HD" | "SD" | null
  hdr: FileQuality["hdr"]
  atmos: boolean
  dtsx: boolean
  channels: "7.1" | "5.1" | "Stereo" | "Mono" | null
  lossless: boolean
  hiRes: boolean
  bitDepth: number | null
  sampleRate: number | null
  /** The main file has subtitles the TV can show (the TV's "CC" label); absent in older scans. */
  subtitles?: boolean
  /** The main file's best audio track is DTS (DTS, DTS-HD, DTS:X): the Sound filter's "DTS". */
  dts?: boolean
  /** The main file's best audio codec as ffprobe names it ("dts", "truehd", "ac3"…), for the TV's cards. */
  audioCodec?: string | null
}

export function resolutionClass(width: number | null, height: number | null): ConcertQuality["resolution"] {
  if (!width || !height) return null
  if (height >= 2000 || width >= 3800) return "4K"
  if (height >= 1000 || width >= 1900) return "Full HD"
  if (height >= 700 || width >= 1260) return "HD"
  return "SD"
}

function channelsLabel(n: number | null): ConcertQuality["channels"] {
  if (!n) return null
  if (n >= 8) return "7.1"
  if (n >= 6) return "5.1"
  if (n === 1) return "Mono"
  return "Stereo"
}

/** Concert summary from its main (largest) file. */
export function summarizeQuality(files: { bytes: number; quality: FileQuality }[]): ConcertQuality {
  const main = [...files].sort((a, b) => b.bytes - a.bytes)[0]?.quality ?? EMPTY_QUALITY
  const profile = main.audioProfile ?? ""
  return {
    resolution: resolutionClass(main.width, main.height),
    hdr: main.hdr,
    atmos: /atmos/i.test(profile),
    dtsx: /dts:x/i.test(profile),
    channels: channelsLabel(main.audioChannels),
    lossless: main.lossless,
    hiRes: main.lossless && ((main.bitDepth ?? 0) > 16 || (main.sampleRate ?? 0) > 48_000),
    bitDepth: main.bitDepth,
    sampleRate: main.sampleRate,
    subtitles: (main.subtitles ?? 0) > 0,
    dts: main.audioCodec === "dts",
    audioCodec: main.audioCodec,
  }
}

/** Sound filter tags (Catalog → Sound, TV Concerts tab), from a concert's best audio track. */
export const SOUND_TAGS = ["immersive", "7.1", "5.1", "stereo", "dts", "lossless", "hires"] as const
export type SoundTag = (typeof SOUND_TAGS)[number]

/** The sound tags of a concert: Atmos / DTS:X, its channel layout, lossless and hi-res. */
export function soundTags(q: ConcertQuality | null | undefined): SoundTag[] {
  if (!q) return []
  const out: SoundTag[] = []
  if (q.atmos || q.dtsx) out.push("immersive")
  if (q.channels === "7.1") out.push("7.1")
  else if (q.channels === "5.1") out.push("5.1")
  else if (q.channels === "Stereo" || q.channels === "Mono") out.push("stereo")
  if (q.dts) out.push("dts")
  if (q.lossless) out.push("lossless")
  if (q.hiRes) out.push("hires")
  return out
}

/** SQL (SQLite JSON) that is true when the concert's quality column has [tag]. */
export function soundTagSql(tag: SoundTag, column = "c.quality"): string {
  const j = (path: string) => `json_extract(${column}, '$.${path}')`
  switch (tag) {
    case "immersive":
      return `(${j("atmos")} = 1 OR ${j("dtsx")} = 1)`
    case "7.1":
      return `${j("channels")} = '7.1'`
    case "5.1":
      return `${j("channels")} = '5.1'`
    case "stereo":
      return `${j("channels")} IN ('Stereo', 'Mono')`
    case "lossless":
      return `${j("lossless")} = 1`
    case "hires":
      return `${j("hiRes")} = 1`
    case "dts":
      return `${j("dts")} = 1`
  }
}

/** Message key (Quality.bestSound.*) of a concert's best sound, for the corner of its card. */
export type BestSound = "atmos" | "dtsx" | "s71" | "s51" | "hires" | "lossless"

/** The single best thing about a concert's sound: Atmos › DTS:X › 7.1 › 5.1 › Hi-Res › Lossless; plain stereo gets none. */
export function bestSound(q: ConcertQuality | null | undefined): BestSound | null {
  if (!q) return null
  if (q.atmos) return "atmos"
  if (q.dtsx) return "dtsx"
  if (q.channels === "7.1") return "s71"
  if (q.channels === "5.1") return "s51"
  if (q.hiRes) return "hires"
  if (q.lossless) return "lossless"
  return null
}

const RESOLUTION_RANK = ["SD", "HD", "Full HD", "4K"]
const SOUND_RANK: (BestSound | null)[] = [null, "lossless", "hires", "s51", "s71", "dtsx", "atmos"]

/**
 * What a band card shows for several concerts: the highest resolution of any of them, and the sound
 * (and picture extras) of the one whose sound ranks best (bestSound). Null when none has a quality.
 */
export function bestOf(qualities: (ConcertQuality | null | undefined)[]): ConcertQuality | null {
  const known = qualities.filter((q): q is ConcertQuality => q != null)
  if (known.length === 0) return null
  const sound = known.reduce((a, b) => (SOUND_RANK.indexOf(bestSound(b)) > SOUND_RANK.indexOf(bestSound(a)) ? b : a))
  const resolution = known.reduce<ConcertQuality["resolution"]>(
    (best, q) => (RESOLUTION_RANK.indexOf(q.resolution ?? "") > RESOLUTION_RANK.indexOf(best ?? "") ? q.resolution : best),
    null,
  )
  return { ...sound, resolution }
}

export type Badge =
  | { key: "resolution"; value: NonNullable<ConcertQuality["resolution"]> }
  | { key: "dolbyVision" }
  | { key: "hdr"; value: "HDR10" | "HLG" }
  | { key: "atmos" }
  | { key: "dtsx" }
  | { key: "channels"; value: NonNullable<ConcertQuality["channels"]> }
  | { key: "lossless"; bitDepth: number | null; sampleRate: number | null; hiRes: boolean }

/** Netflix-style badge list, most important first (FR-051). Labels are resolved via i18n. */
export function qualityBadges(q: ConcertQuality | null): Badge[] {
  if (!q) return []
  const out: Badge[] = []
  if (q.resolution) out.push({ key: "resolution", value: q.resolution })
  if (q.hdr === "DV" || q.hdr === "DV+HDR10") out.push({ key: "dolbyVision" })
  if (q.hdr === "HDR10" || q.hdr === "HLG") out.push({ key: "hdr", value: q.hdr })
  if (q.atmos) out.push({ key: "atmos" })
  else if (q.dtsx) out.push({ key: "dtsx" })
  if (q.channels && q.channels !== "Stereo" && q.channels !== "Mono") out.push({ key: "channels", value: q.channels })
  if (q.lossless && !q.resolution) out.push({ key: "lossless", bitDepth: q.bitDepth, sampleRate: q.sampleRate, hiRes: q.hiRes })
  return out
}
