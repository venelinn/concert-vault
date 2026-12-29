// Catalog URL state (contracts/url-state.md, FR-014–FR-018, FR-057). Invalid values are ignored.

import type { MissingFilter } from "../stats/library.ts"
import { SOUND_TAGS, type SoundTag } from "../scan/quality.ts"

export type CatalogSort = "date" | "artist" | "title" | "added"
/** Picture quality tiers (ConcertQuality.resolution) and their short URL keys. */
export const QUALITY_TIERS = ["4K", "Full HD", "HD", "SD"] as const
export type QualityTier = (typeof QUALITY_TIERS)[number]
const QUALITY_KEYS: Record<QualityTier, string> = { "4K": "4k", "Full HD": "fhd", HD: "hd", SD: "sd" }
/** Sound tags' short URL keys (?sound=51). */
const SOUND_KEYS: Record<SoundTag, string> = { immersive: "atmos", "7.1": "71", "5.1": "51", stereo: "stereo", dts: "dts", lossless: "lossless", hires: "hires" }
export type CatalogState = {
  q: string
  sort: CatalogSort
  dir: "asc" | "desc"
  /** Band genres (any of them; matched case-insensitively). */
  genres: string[]
  /** Picture quality (any of them). */
  quality: QualityTier[]
  /** Sound (any of them): Atmos / DTS:X, 7.1, 5.1, stereo, lossless, hi-res. */
  sound: SoundTag[]
  /** Decades by first year, e.g. 1990 (any of them). */
  decades: number[]
  media: "audio" | "video" | null
  /** Concert recordings, documentaries / movies or clips only. */
  type: "concert" | "film" | "clip" | null
  page: number
  /** Group a band's concerts into one stacked card (default on). */
  group: boolean
  /** "only": concerts in an open duplicate group; "preferred": hide non-preferred copies. */
  dups: "only" | "preferred" | null
  /** Poster grid or list (table) view (FR-040). */
  view: "grid" | "list"
  /** Concerts missing a detail, linked from the Stats page (FR-068). */
  missing: MissingFilter | null
  /** With `missing`: the concerts whose gap the owner ignored instead, to bring one back. */
  ignored: boolean
  /** Only concerts on My list (spec 002). Ignored by the published copy. */
  list: boolean
}

const MISSING_FILTERS: readonly MissingFilter[] = ["artist", "date", "venue", "city", "cover", "band", "setlist", "files", "incomplete"]

export const DEFAULT_STATE: CatalogState = { q: "", sort: "date", dir: "desc", genres: [], quality: [], sound: [], decades: [], media: null, type: null, page: 1, group: true, dups: null, view: "grid", missing: null, ignored: false, list: false }

/** Natural default direction per sort (newest first, A→Z, most recently added first). */
export const DEFAULT_DIR: Record<CatalogSort, "asc" | "desc"> = { date: "desc", artist: "asc", title: "asc", added: "desc" }

type Params = Record<string, string | string[] | undefined>

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)
const many = (v: string | string[] | undefined) => (v === undefined ? [] : Array.isArray(v) ? v : [v])
const unique = <T>(list: T[]) => [...new Set(list)]

export function parseCatalogState(params: Params): CatalogState {
  const sortRaw = one(params.sort)
  const sort: CatalogSort = sortRaw === "artist" || sortRaw === "title" || sortRaw === "added" || sortRaw === "date" ? sortRaw : "date"
  const dirRaw = one(params.dir)
  const media = one(params.media)
  const page = Number(one(params.page))
  const genres = unique(many(params.genre).map((g) => g.trim().slice(0, 80)).filter(Boolean)).slice(0, 20)
  const quality = unique(many(params.quality).flatMap((k) => QUALITY_TIERS.filter((tier) => QUALITY_KEYS[tier] === k)))
  const sound = unique(many(params.sound).flatMap((k) => SOUND_TAGS.filter((tag) => SOUND_KEYS[tag] === k)))
  const decades = unique(many(params.decade).map(Number).filter((d) => Number.isInteger(d) && d >= 1900 && d <= 2100 && d % 10 === 0)).sort((a, b) => b - a)
  const dups = one(params.dups)
  const type = one(params.type)
  const missing = one(params.missing) as MissingFilter | undefined
  return {
    q: (one(params.q) ?? "").trim().slice(0, 200),
    sort,
    dir: dirRaw === "asc" || dirRaw === "desc" ? dirRaw : DEFAULT_DIR[sort],
    genres,
    quality,
    sound,
    decades,
    media: media === "audio" || media === "video" ? media : null,
    type: type === "concert" || type === "film" || type === "clip" ? type : null,
    page: Number.isInteger(page) && page > 1 ? page : 1,
    group: one(params.group) !== "0",
    dups: dups === "only" || dups === "preferred" ? dups : null,
    view: one(params.view) === "list" ? "list" : "grid",
    missing: missing && MISSING_FILTERS.includes(missing) ? missing : null,
    ignored: one(params.ignored) === "1" && !!missing && MISSING_FILTERS.includes(missing),
    list: one(params.list) === "1",
  }
}

/** How many filters narrow the list (for the Filters button badge). */
export function activeFilterCount(s: CatalogState): number {
  return s.genres.length + s.quality.length + s.sound.length + s.decades.length + (s.media ? 1 : 0) + (s.type ? 1 : 0) + (s.list ? 1 : 0) + (s.missing ? 1 : 0) + (s.dups ? 1 : 0)
}

/** Query string for a state, omitting defaults (so URLs stay short and bookmarkable). */
export function serializeCatalogState(state: Partial<CatalogState>): string {
  const s = { ...DEFAULT_STATE, ...state }
  const p = new URLSearchParams()
  if (s.q) p.set("q", s.q)
  if (s.sort !== "date") p.set("sort", s.sort)
  if (s.dir !== DEFAULT_DIR[s.sort]) p.set("dir", s.dir)
  for (const g of s.genres) p.append("genre", g)
  for (const tier of s.quality) p.append("quality", QUALITY_KEYS[tier])
  for (const tag of s.sound) p.append("sound", SOUND_KEYS[tag])
  for (const d of s.decades) p.append("decade", String(d))
  if (s.media) p.set("media", s.media)
  if (s.type) p.set("type", s.type)
  if (!s.group) p.set("group", "0")
  if (s.dups) p.set("dups", s.dups)
  if (s.view === "list") p.set("view", "list")
  if (s.missing) p.set("missing", s.missing)
  if (s.missing && s.ignored) p.set("ignored", "1")
  if (s.list) p.set("list", "1")
  if (s.page > 1) p.set("page", String(s.page))
  return p.toString()
}
