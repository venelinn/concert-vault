// Catalog search / sort / filter / band grouping in the browser for the published copy
// (FR-061). Mirrors `catalogQuery` in src/lib/db/queries.ts exactly (tests/unit/publish.test.ts).

import type { CatalogItem } from "../db/queries.ts"
import { bestOf, soundTags } from "../scan/quality.ts"
import { normalizeText } from "../search/normalize.ts"
import type { CatalogState } from "../search/url-state.ts"

/** A catalog item plus the precomputed columns the SQL query sorts and filters on. */
export type PublishedItem = CatalogItem & {
  searchText: string
  sortDate: string | null
  sortArtist: string | null
  addedAt: string
  /** Lower-cased band genre (artist_lookup.genre), for the genre filter. */
  genre: string | null
  /** Concert total size on disk (spec 004 FR-008); per-file sizes stay out of the copy. */
  totalBytes: number
}


/** SQLite ordering: NULL first ascending; text compared by code unit (binary collation). */
function cmpValue(a: string | number | null, b: string | number | null): number {
  if (a === b) return 0
  if (a === null) return -1
  if (b === null) return 1
  return a < b ? -1 : 1
}

/** SQLite lower(): ASCII only. */
function asciiLower(v: string): string {
  return v.replace(/[A-Z]/g, (c) => c.toLowerCase())
}

type Column = { value: (i: PublishedItem) => string | number | null; desc?: boolean }

function columns(state: CatalogState): Column[] {
  const desc = state.dir === "desc"
  const show = (i: PublishedItem) => i.title ?? i.venue
  switch (state.sort) {
    case "date":
      return [{ value: (i) => (i.sortDate === null ? 1 : 0) }, { value: (i) => i.sortDate, desc }, { value: (i) => i.sortArtist }]
    case "artist":
      return [{ value: (i) => (i.sortArtist === null ? 1 : 0) }, { value: (i) => i.sortArtist, desc }, { value: (i) => i.sortDate, desc: true }]
    case "title":
      return [{ value: (i) => (show(i) === null ? 1 : 0) }, { value: (i) => { const s = show(i); return s === null ? null : asciiLower(s) }, desc }]
    case "added":
      return [{ value: (i) => i.addedAt, desc }, { value: (i) => i.sortArtist }]
  }
}

function comparator(state: CatalogState): (a: PublishedItem, b: PublishedItem) => number {
  const cols: Column[] = [...columns(state), { value: (i) => i.id }]
  return (a, b) => {
    for (const c of cols) {
      const r = cmpValue(c.value(a), c.value(b))
      if (r !== 0) return c.desc ? -r : r
    }
    return 0
  }
}

export type PublishedPage = { items: (PublishedItem & { groupCount?: number })[]; total: number; concerts: number; page: number; pageCount: number }

export function queryPublished(all: PublishedItem[], state: CatalogState, pageSize = 60): PublishedPage {
  const words = normalizeText(state.q).split(" ").filter(Boolean).slice(0, 8)
  const genres = new Set(state.genres.map(asciiLower))
  const quality = new Set<string>(state.quality)
  const sound = new Set<string>(state.sound)
  const decades = new Set(state.decades)
  const matched = all.filter(
    (i) =>
      words.every((w) => i.searchText.includes(w)) &&
      (genres.size === 0 || (i.genre !== null && genres.has(i.genre))) &&
      (quality.size === 0 || (i.quality?.resolution != null && quality.has(i.quality.resolution))) &&
      (sound.size === 0 || soundTags(i.quality).some((tag) => sound.has(tag))) &&
      (decades.size === 0 || (i.sortDate !== null && decades.has(Number(i.sortDate.slice(0, 3)) * 10))) &&
      (!state.media || i.mediaType === state.media),
  )
  const cmp = comparator(state)
  let rows: (PublishedItem & { groupCount?: number })[]
  if (state.group) {
    const groups = new Map<string, PublishedItem[]>()
    for (const i of matched) {
      const key = i.artistKey ?? i.id
      const list = groups.get(key)
      if (list) list.push(i)
      else groups.set(key, [i])
    }
    // A band card shows the best picture and sound of any of its concerts.
    rows = [...groups.values()].map((list) => ({ ...[...list].sort(cmp)[0], groupCount: list.length, quality: bestOf(list.map((i) => i.quality)) })).sort(cmp)
  } else rows = [...matched].sort(cmp)
  const total = rows.length
  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  const page = Math.min(Math.max(1, state.page), pageCount)
  return { items: rows.slice((page - 1) * pageSize, page * pageSize), total, concerts: matched.length, page, pageCount }
}

