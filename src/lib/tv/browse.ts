// The TV's Concerts tab (contracts/tv-api.md `GET /browse`): the whole filtered catalog as rails,
// one per band when grouped (like the web's stacked band cards), else rows of RAIL_SIZE in order.

import type { SoundTag } from "../scan/quality.ts"
import type { Db } from "../db/connection.ts"
import { catalogQuery, type CatalogFacets, type CatalogItem } from "../db/queries.ts"
import type { CatalogState } from "../search/url-state.ts"
import { loadSummaries, viewingData } from "./catalog.ts"
import type { ConcertSummary } from "./present.ts"

/** Concerts per rail when not grouped. */
export const RAIL_SIZE = 7
/** The library is a few hundred concerts; this only guards against a runaway response. */
const MAX_CONCERTS = 5000

export type RailIds = { id: string; title: string; ids: string[] }

/**
 * Splits catalog items (already sorted) into rails. Grouped: one rail per band, bands in the order
 * their first concert appears, concerts without a band alone; title = the band's name. Ungrouped:
 * consecutive rows of [RAIL_SIZE], untitled.
 */
export function railsOf(items: Pick<CatalogItem, "id" | "artist" | "artistKey">[], group: boolean): RailIds[] {
  if (!group) {
    const rails: RailIds[] = []
    for (let i = 0; i < items.length; i += RAIL_SIZE) {
      rails.push({ id: `row-${i / RAIL_SIZE}`, title: "", ids: items.slice(i, i + RAIL_SIZE).map((c) => c.id) })
    }
    return rails
  }
  const byBand = new Map<string, RailIds>()
  for (const c of items) {
    const key = c.artistKey ? `band-${c.artistKey}` : `concert-${c.id}`
    const rail = byBand.get(key) ?? { id: key, title: c.artist ?? "", ids: [] }
    rail.ids.push(c.id)
    byBand.set(key, rail)
  }
  return [...byBand.values()]
}

export type Browse = {
  genres: { genre: string; count: number }[]
  /** Sound filter tags some concert has (Concerts tab chips). */
  sounds: { sound: SoundTag; count: number }[]
  /** The rest of the web's Filters panel: picture tiers, decades, concerts vs. films (whole catalog). */
  qualities: CatalogFacets["qualities"]
  decades: CatalogFacets["decades"]
  types: CatalogFacets["types"]
  total: number
  rails: { id: string; title: string; items: ConcertSummary[] }[]
}

/** [state] as the web catalog reads it (every Filters panel field); My list is never grouped (as on the web). */
export function loadBrowse(db: Db, state: CatalogState): Browse {
  const page = catalogQuery(db, { ...state, group: false, page: 1 }, MAX_CONCERTS)
  const summaries = new Map(loadSummaries(db, page.items.map((i) => i.id), viewingData(db)).map((s) => [s.id, s]))
  const rails = railsOf(page.items, state.group && !state.list).map((r) => ({
    id: r.id,
    title: r.title,
    items: r.ids.map((id) => summaries.get(id)).filter((s): s is ConcertSummary => s !== undefined),
  }))
  return { genres: page.genres, sounds: page.sounds, qualities: page.qualities, decades: page.decades, types: page.types, total: page.total, rails }
}
