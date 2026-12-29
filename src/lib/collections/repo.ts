// Collections (spec 012): the owner's series answers and ticks, the TMDb details cache, and the
// collections built from them.

import type { Db } from "../db/connection.ts"
import { stmt } from "../db/statements.ts"
import { concertSongs } from "../playlists/songs.ts"
import { songListItems, type SongListConcert, type SongListItem, type SongListKind, type SongListRecord } from "./song-lists.ts"
import { buildCollections, DOCUMENTARY, type FolderSource, suggestDocumentaries, suggestSeries, type Collection, type CollectionConcert, type Facts, type SeriesSuggestion } from "./build.ts"

type ConcertRow = {
  id: string
  artist: string | null
  title: string | null
  rel_path: string
  venue: string | null
  date: string | null
  content_type: string | null
  match_provider: string | null
  match_id: string | null
  source_id: string
}

function concertRows(db: Db): ConcertRow[] {
  return stmt(
    db,
    `SELECT id, COALESCE(artist_override, scanned_artist) AS artist, title, rel_path,
            NULLIF(COALESCE(venue_override, scanned_venue), '') AS venue, COALESCE(date_override, scanned_date) AS date,
            content_type, match_provider, match_id, source_id
     FROM concert WHERE status = 'present' AND content_type IS NOT 'home'`,
  ).all() as ConcertRow[]
}

const toConcert = (r: ConcertRow): CollectionConcert => ({
  id: r.id,
  artist: r.artist,
  title: r.title,
  name: r.rel_path.split("/").pop() ?? null,
  venue: r.venue,
  date: r.date,
  contentType: r.content_type,
  sourceId: r.source_id,
})

/** Concert id → TMDb id, for concerts matched on TMDb. */
function tmdbIds(rows: ConcertRow[]): Map<string, string> {
  return new Map(rows.filter((r) => r.match_provider === "tmdb" && r.match_id).map((r) => [r.id, r.match_id as string]))
}

const parseList = (json: string): string[] => {
  try {
    const v = JSON.parse(json) as unknown
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").map((x) => x.toLowerCase()) : []
  } catch {
    return []
  }
}

export function factsMap(db: Db): Map<string, Facts> {
  const rows = stmt(db, "SELECT match_id, genres, keywords, companies FROM tmdb_facts").all() as { match_id: string; genres: string; keywords: string; companies: string }[]
  return new Map(rows.map((r) => [r.match_id, { genres: parseList(r.genres), keywords: parseList(r.keywords), companies: parseList(r.companies) }]))
}

export function saveFacts(db: Db, matchId: string, facts: Facts): void {
  stmt(
    db,
    `INSERT INTO tmdb_facts (match_id, genres, keywords, companies, fetched_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (match_id) DO UPDATE SET genres = excluded.genres, keywords = excluded.keywords, companies = excluded.companies, fetched_at = excluded.fetched_at`,
  ).run(matchId, JSON.stringify(facts.genres), JSON.stringify(facts.keywords), JSON.stringify(facts.companies), new Date().toISOString())
}

/** TMDb ids of present concerts whose details haven't been looked up yet. */
export function missingFacts(db: Db): string[] {
  const have = factsMap(db)
  return [...new Set(tmdbIds(concertRows(db)).values())].filter((id) => !have.has(id))
}

type Decision = { concert_id: string; series: string; decision: "yes" | "no" }

function decisions(db: Db): Decision[] {
  return stmt(db, "SELECT concert_id, series, decision FROM concert_series").all() as Decision[]
}

export function setSeriesDecision(db: Db, concertId: string, series: string, decision: "yes" | "no"): void {
  stmt(
    db,
    `INSERT INTO concert_series (concert_id, series, decision, decided_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (concert_id, series) DO UPDATE SET decision = excluded.decision, decided_at = excluded.decided_at`,
  ).run(concertId, series, decision, new Date().toISOString())
}

/** Series the owner said yes to, by concert. */
export function seriesOf(db: Db): Map<string, string[]> {
  const yes = new Map<string, string[]>()
  for (const d of decisions(db)) if (d.decision === "yes" && d.series !== DOCUMENTARY) yes.set(d.concert_id, [...(yes.get(d.concert_id) ?? []), d.series])
  return yes
}

/** Accepting a Documentary suggestion: the concert's type becomes Documentary ("film"). */
export function markDocumentary(db: Db, concertId: string): void {
  stmt(db, "UPDATE concert SET content_type = 'film' WHERE id = ?").run(concertId)
}

export function setCollectionShown(db: Db, id: string, shown: boolean): void {
  stmt(
    db,
    `INSERT INTO collection_choice (id, shown, decided_at) VALUES (?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET shown = excluded.shown, decided_at = excluded.decided_at`,
  ).run(id, shown ? 1 : 0, new Date().toISOString())
}

function choices(db: Db): Map<string, boolean> {
  const rows = stmt(db, "SELECT id, shown FROM collection_choice").all() as { id: string; shown: number | boolean }[]
  return new Map(rows.map((r) => [r.id, Boolean(r.shown)]))
}

/** The owner's order of each collection they rearranged (FR-008), with when it last changed. */
export function collectionOrders(db: Db): Map<string, { ids: string[]; updatedAt: string }> {
  const rows = stmt(db, "SELECT id, concert_ids, updated_at FROM collection_order").all() as { id: string; concert_ids: string; updated_at: string }[]
  return new Map(rows.map((r) => [r.id, { ids: parseIds(r.concert_ids), updatedAt: r.updated_at }]))
}

const parseIds = (json: string): string[] => {
  try {
    const v = JSON.parse(json) as unknown
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []
  } catch {
    return []
  }
}

export function setCollectionOrder(db: Db, id: string, concertIds: string[]): void {
  stmt(
    db,
    `INSERT INTO collection_order (id, concert_ids, updated_at) VALUES (?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET concert_ids = excluded.concert_ids, updated_at = excluded.updated_at`,
  ).run(id, JSON.stringify(concertIds), new Date().toISOString())
}

/** Back to oldest first. */
export function clearCollectionOrder(db: Db, id: string): void {
  stmt(db, "DELETE FROM collection_order WHERE id = ?").run(id)
}

/** Every collection the library has enough concerts for, shown or not. */
export function allCollections(db: Db): Collection[] {
  const folders = stmt(db, "SELECT id, name FROM source ORDER BY name").all() as FolderSource[]
  const orders = new Map([...collectionOrders(db)].map(([id, o]) => [id, o.ids]))
  return buildCollections(concertRows(db).map(toConcert), seriesOf(db), choices(db), folders.map((f) => ({ id: f.id, name: f.name })), orders)
}

export function shownCollections(db: Db): Collection[] {
  return allCollections(db).filter((c) => c.shown)
}

export type Suggestions = { series: SeriesSuggestion[]; documentaries: string[] }

/** What Settings → Collections asks the owner about. */
export function collectionSuggestions(db: Db): Suggestions {
  const rows = concertRows(db)
  const concerts = rows.map(toConcert)
  const facts = factsMap(db)
  const ids = tmdbIds(rows)
  const decided = new Set(decisions(db).map((d) => `${d.concert_id}|${d.series}`))
  return { series: suggestSeries(concerts, facts, ids, decided), documentaries: suggestDocumentaries(concerts, facts, ids, decided) }
}

// ---- Song lists (spec 012 phase 2) ----

type SongListRow = { id: string; kind: SongListKind; value: string; name: string; created_at: string; updated_at: string; deleted_at: string | null }

const toRecord = (r: SongListRow): SongListRecord => ({ id: r.id, kind: r.kind, value: r.value, name: r.name, createdAt: r.created_at, updatedAt: r.updated_at, deletedAt: r.deleted_at })

/** Saved song lists, newest first (deleted ones as tombstones when asked, for the NAS copy). */
export function songListRecords(db: Db, withDeleted = false): SongListRecord[] {
  const rows = stmt(db, "SELECT * FROM song_list ORDER BY updated_at DESC").all() as SongListRow[]
  return rows.filter((r) => withDeleted || !r.deleted_at).map(toRecord)
}

export function getSongList(db: Db, id: string): SongListRecord | null {
  const row = stmt(db, "SELECT * FROM song_list WHERE id = ?").get(id) as SongListRow | undefined
  return row && !row.deleted_at ? toRecord(row) : null
}

/** Saves a song list or its deletion; newest wins against what the Mac has. True when it was taken. */
export function applySongList(db: Db, rec: SongListRecord): boolean {
  const row = stmt(db, "SELECT updated_at, deleted_at FROM song_list WHERE id = ?").get(rec.id) as { updated_at: string; deleted_at: string | null } | undefined
  const stamp = rec.deletedAt ?? rec.updatedAt
  if (row && (row.deleted_at ?? row.updated_at) >= stamp) return false
  stmt(
    db,
    `INSERT INTO song_list (id, kind, value, name, created_at, updated_at, deleted_at) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET name = excluded.name, updated_at = excluded.updated_at, deleted_at = excluded.deleted_at`,
  ).run(rec.id, rec.kind, rec.value, rec.name, rec.createdAt ?? rec.updatedAt, rec.updatedAt, rec.deletedAt ?? null)
  return true
}

/** Every present concert with its songs, for filling song lists. */
function songConcerts(db: Db): SongListConcert[] {
  const concerts = stmt(db, "SELECT id, COALESCE(date_override, scanned_date) AS date, COALESCE(artist_override, scanned_artist) AS artist FROM concert WHERE status = 'present' AND content_type IS NOT 'home'").all() as { id: string; date: string | null; artist: string | null }[]
  const files = stmt(db, "SELECT concert_id, id, rel_path, bytes, duration_seconds, chapters FROM media_file ORDER BY concert_id").all() as ({ concert_id: string } & Parameters<typeof concertSongs>[0][number])[]
  const byConcert = new Map<string, Parameters<typeof concertSongs>[0]>()
  for (const f of files) byConcert.set(f.concert_id, [...(byConcert.get(f.concert_id) ?? []), f])
  return concerts.map((c) => ({ ...c, songs: concertSongs(byConcert.get(c.id) ?? []) }))
}

export type SongListView = SongListRecord & { items: SongListItem[] }

/** The saved song lists with what they hold now. */
export function songLists(db: Db): SongListView[] {
  const saved = songListRecords(db)
  if (saved.length === 0) return []
  const concerts = songConcerts(db)
  return saved.map((s) => ({ ...s, items: songListItems(s.kind, s.value, concerts) }))
}
