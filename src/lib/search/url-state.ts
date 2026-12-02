// Catalog URL state (contracts/url-state.md, FR-014–FR-018, FR-057). Invalid values are ignored.

import type { MissingFilter } from "../stats/library.ts"

export type CatalogSort = "date" | "artist" | "title" | "added"
export type CatalogState = {
  q: string
  sort: CatalogSort
  dir: "asc" | "desc"
  genre: string | null
  media: "audio" | "video" | null
  page: number
  /** Group a band's concerts into one stacked card (default on). */
  group: boolean
  /** "only": concerts in an open duplicate group; "preferred": hide non-preferred copies. */
  dups: "only" | "preferred" | null
  /** Poster grid or list (table) view (FR-040). */
  view: "grid" | "list"
  /** Concerts missing a detail, linked from the Stats page (FR-068). */
  missing: MissingFilter | null
  /** Only concerts on My list (spec 002). Ignored by the published copy. */
  list: boolean
}

const MISSING_FILTERS: readonly MissingFilter[] = ["artist", "date", "venue", "cover", "band", "setlist", "files", "incomplete"]

export const DEFAULT_STATE: CatalogState = { q: "", sort: "date", dir: "desc", genre: null, media: null, page: 1, group: true, dups: null, view: "grid", missing: null, list: false }

/** Natural default direction per sort (newest first, A→Z, most recently added first). */
export const DEFAULT_DIR: Record<CatalogSort, "asc" | "desc"> = { date: "desc", artist: "asc", title: "asc", added: "desc" }

type Params = Record<string, string | string[] | undefined>

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

export function parseCatalogState(params: Params): CatalogState {
  const sortRaw = one(params.sort)
  const sort: CatalogSort = sortRaw === "artist" || sortRaw === "title" || sortRaw === "added" || sortRaw === "date" ? sortRaw : "date"
  const dirRaw = one(params.dir)
  const media = one(params.media)
  const page = Number(one(params.page))
  const genre = one(params.genre)?.trim()
  const dups = one(params.dups)
  const missing = one(params.missing) as MissingFilter | undefined
  return {
    q: (one(params.q) ?? "").trim().slice(0, 200),
    sort,
    dir: dirRaw === "asc" || dirRaw === "desc" ? dirRaw : DEFAULT_DIR[sort],
    genre: genre ? genre.slice(0, 80) : null,
    media: media === "audio" || media === "video" ? media : null,
    page: Number.isInteger(page) && page > 1 ? page : 1,
    group: one(params.group) !== "0",
    dups: dups === "only" || dups === "preferred" ? dups : null,
    view: one(params.view) === "list" ? "list" : "grid",
    missing: missing && MISSING_FILTERS.includes(missing) ? missing : null,
    list: one(params.list) === "1",
  }
}

/** Query string for a state, omitting defaults (so URLs stay short and bookmarkable). */
export function serializeCatalogState(state: Partial<CatalogState>): string {
  const s = { ...DEFAULT_STATE, ...state }
  const p = new URLSearchParams()
  if (s.q) p.set("q", s.q)
  if (s.sort !== "date") p.set("sort", s.sort)
  if (s.dir !== DEFAULT_DIR[s.sort]) p.set("dir", s.dir)
  if (s.genre) p.set("genre", s.genre)
  if (s.media) p.set("media", s.media)
  if (!s.group) p.set("group", "0")
  if (s.dups) p.set("dups", s.dups)
  if (s.view === "list") p.set("view", "list")
  if (s.missing) p.set("missing", s.missing)
  if (s.list) p.set("list", "1")
  if (s.page > 1) p.set("page", String(s.page))
  return p.toString()
}
