// Builds the TV snapshot's catalog (spec 003, contracts/nas-snapshot.md): every concert in the TV API's
// shapes (spec 002 present.ts), with NAS locations instead of Mac URLs, snapshot paths for artwork,
// and the fields the TV needs to sort, filter, group and search on its own.

import { tvPlaylists, type TvPlaylist } from "../tv/playlists.ts"
import { STATS_PERIODS, tvStats, type TvStatsView } from "../history/tv-stats.ts"
import { readFileSync } from "node:fs"
import path from "node:path"
import { existingCachePath } from "../artwork/process.ts"
import { getArtwork } from "../artwork/repo.ts"
import { artIdOf, isAmbientBackdrop } from "../artwork/ambient.ts"
import { ensureDerivedUpToDate, listMediaFiles } from "../db/concerts.ts"
import type { Db } from "../db/connection.ts"
import { catalogQuery, parseQuality } from "../db/queries.ts"
import { soundTags, type SoundTag } from "../scan/quality.ts"
import { normalizeText } from "../search/normalize.ts"
import { DEFAULT_STATE, type QualityTier } from "../search/url-state.ts"
import { featuredConcertIds, homeShelves } from "../shelves/home.ts"
import { loadDetail, viewingData } from "../tv/catalog.ts"
import type { ConcertDetail, PlayableFile } from "../tv/present.ts"
import { nasLocation, type SmbMount } from "./nas-paths.ts"
import { listExtras } from "../db/extras.ts"
import { playCounts } from "../history/sessions.ts"

/** Snapshot format version (contract `manifest.format`). */
export const SNAPSHOT_FORMAT = 1

export type NasPlayableFile = Omit<PlayableFile, "url"> & {
  /** "<share>/<path>" on the NAS, or null when the file isn't on the NAS. */
  location: string | null
  /** Always empty: song preview frames are no longer published (older TVs read the field). */
  previews: Record<string, string>
}

export type ConcertNas = Omit<ConcertDetail, "playlist" | "extras"> & {
  playlist: NasPlayableFile[]
  /** The concert's extras (FR-002 rule 3a), placed on the NAS like the playlist; the ones not on it left out. */
  extras: NasPlayableFile[]
  addedAt: string
  sortDate: string | null
  sortArtist: string | null
  artistKey: string | null
  genres: string[]
  /** Sound filter tags (Concerts tab): Atmos / DTS:X, 7.1, 5.1, stereo, lossless, hi-res. */
  sound: SoundTag[]
  /** The Picture filter's tier (the web's 4K / Full HD / HD / SD), unlike `quality`'s 4K / HD / SD. */
  resolution: QualityTier | null
  /** A documentary or movie rather than a concert recording (the Type filter). */
  film: boolean
  /** A home video (spec 018): kept out of Concerts, Home rows, Play next and stats; search and playlists find it. */
  home: boolean
  /** The backdrop is a real picture, Full HD or more, filling the frame: shown by the TV screensaver (spec 008). */
  ambient: boolean
  searchText: string
  /** When the Mac last recorded progress / added it to My list, for ordering those shelves on the TV. */
  progressAt: string | null
  listedAt: string | null
  /** Viewings across all TVs and the newest one (spec 007): "Most played", "Recently watched". */
  playCount: number
  lastPlayedAt: string | null
  /** The last scan found the files: a concert not on the NAS can still play through the Mac. */
  present: boolean
}

export type NasCatalog = {
  /** The first of `featuredIds` (for older TV apps). */
  featuredId: string | null
  /** "Featured tonight": the hero's concerts, the same as the web's (spec 009 FR-012). */
  featuredIds: string[]
  genres: { genre: string; count: number }[]
  sounds: { sound: SoundTag; count: number }[]
  shelves: { id: string; title: string; ids: string[] }[]
  concerts: ConcertNas[]
  /** Playlists (spec 011): Most played songs, then the owner's, deleted ones as tombstones (no items). */
  playlists: TvPlaylist[]
  /** The TV's stats screen for each period ("7", "30", "180"), as GET /stats answers. */
  stats?: Record<string, TvStatsView>
}

/**
 * A catalog plus the files it references (snapshot path → absolute source path on the Mac).
 */
export type BuiltCatalog = { catalog: NasCatalog; files: Map<string, string> }

// Shelves the TV computes itself from its own viewing data (contract).
const TV_SHELVES = new Set(["continue", "my-list"])

/** Home shelf titles from the web app's messages, so they are defined once (spec 002 research T9). */
function shelfTitle(titleKey: string, values: Record<string, string | number> | undefined): string {
  let titles: Record<string, string> = {}
  try {
    titles = JSON.parse(readFileSync(path.join(process.cwd(), "messages/en.json"), "utf8")).Home.shelves
  } catch {
    // Fall back to the key.
  }
  return (titles[titleKey] ?? titleKey).replace(/\{(\w+)\}/g, (_, k: string) => String(values?.[k] ?? ""))
}

// "art/<id>/<size>?v=<version>" (spec 002 artUrl) → snapshot path and source file.
const ART_URL = /^art\/([0-9a-f-]{36})\/(sm|lg)\?v=([0-9a-z]+)$/

function snapshotArt(db: Db, url: string | null, files: Map<string, string>): string | null {
  const m = url ? ART_URL.exec(url) : null
  if (!m) return null
  const [, id, size, version] = m
  const row = getArtwork(db, id)
  const source = row ? existingCachePath(row.cache_key, size as "sm" | "lg") : null
  if (!source) return null
  const name = `art/${id}-${version}-${size}${path.extname(source) || ".webp"}`
  files.set(name, source)
  return name
}

type Row = { id: string; status: string; progress_at: string | null; listed_at: string | null; added_at: string; sort_date: string | null; sort_artist: string | null; artist_key: string | null; source_path: string; genre: string | null; quality: string | null; content_type: string | null }

/** The catalog JSON and its files, from the live database (read-only). */
export async function buildCatalog(db: Db, mounts: SmbMount[]): Promise<BuiltCatalog> {
  ensureDerivedUpToDate(db)
  const files = new Map<string, string>()
  const viewing = viewingData(db)
  const plays = playCounts(db)
  const rows = db
    .prepare(
      `SELECT c.id, c.status, p.updated_at AS progress_at, w.added_at AS listed_at, c.added_at, c.sort_date, c.sort_artist, c.artist_key, c.quality, c.content_type, s.path AS source_path, l.genre
       FROM concert c JOIN source s ON s.id = c.source_id LEFT JOIN artist_lookup l ON l.artist_key = c.artist_key
       LEFT JOIN playback_progress p ON p.concert_id = c.id LEFT JOIN watchlist_entry w ON w.concert_id = c.id
       ORDER BY (c.sort_date IS NULL), c.sort_date DESC, c.sort_artist, c.id`,
    )
    .all() as Row[]

  const concerts: ConcertNas[] = []
  for (const row of rows) {
    const detail = await loadDetail(db, row.id, viewing)
    if (!detail) continue
    const relPaths = new Map([...listMediaFiles(db, row.id), ...listExtras(db, row.id)].map((f) => [f.id, f.rel_path]))
    // The Mac's "media/<id>" url is replaced by the file's place on the NAS.
    const onNasFile = (file: PlayableFile): NasPlayableFile => {
      const rel = relPaths.get(file.id)
      const { id, durationSeconds, bytes, container, videoCodec, audioCodec, audioChannels, title, chapters } = file
      return { id, durationSeconds, bytes, container, videoCodec, audioCodec, audioChannels, title, chapters, location: rel ? nasLocation(path.join(row.source_path, rel), mounts) : null, previews: {} }
    }
    const playlist = detail.playlist.map(onNasFile)
    const extras = detail.extras.map(onNasFile).filter((f) => f.location !== null)
    const onNas = playlist.length > 0 && playlist.every((f) => f.location !== null)
    concerts.push({
      ...detail,
      // Playable from the NAS when the last scan found the files and every one of them is on the NAS
      // (not whether the Mac has the share mounted right now).
      available: row.status === "present" && onNas,
      poster: snapshotArt(db, detail.poster, files),
      backdrop: snapshotArt(db, detail.backdrop, files),
      logo: snapshotArt(db, detail.logo, files),
      // Member photos as NAS files too (spec 017), so the row shows with the Mac off.
      members: detail.members ? { ...detail.members, list: detail.members.list.map((m) => ({ ...m, photo: snapshotArt(db, m.photo, files) })) } : null,
      playlist,
      extras,
      addedAt: row.added_at,
      sortDate: row.sort_date,
      sortArtist: row.sort_artist,
      artistKey: row.artist_key,
      genres: row.genre ? [row.genre] : [],
      sound: soundTags(parseQuality(row.quality)),
      resolution: parseQuality(row.quality)?.resolution ?? null,
      film: row.content_type === "film",
      home: row.content_type === "home",
      // The backdrop is good enough for the TV screensaver (spec 008).
      ambient: isAmbientBackdrop(getArtwork(db, artIdOf(detail.backdrop) ?? "")),
      // Not the Mac's search_text: that one includes the owner's notes, which never leave the Mac.
      present: row.status === "present",
      progressAt: row.progress_at,
      listedAt: row.listed_at,
      playCount: plays.get(row.id)?.playCount ?? 0,
      lastPlayedAt: plays.get(row.id)?.lastPlayedAt ?? null,
      searchText: normalizeText([detail.artist, detail.title, detail.venue, detail.city, detail.date].filter(Boolean).join(" ")),
    })
  }

  // Cards use the small backdrop (spec 002); the concert page the large one: ship both.
  for (const c of concerts) {
    const small = c.backdrop?.replace(/-lg(\.\w+)$/, "-sm$1")
    if (small && small !== c.backdrop) {
      const m = /^art\/([0-9a-f-]{36})-/.exec(small)
      const row = m ? getArtwork(db, m[1]) : undefined
      const source = row ? existingCachePath(row.cache_key, "sm") : null
      if (source) files.set(small, source)
    }
  }

  const shelves = homeShelves(db)
    .filter((s) => !TV_SHELVES.has(s.id))
    .map((s) => ({ id: s.id, title: shelfTitle(s.titleKey, s.titleValues), ids: s.items.map((i) => i.id) }))
  const { genres, sounds } = catalogQuery(db, { ...DEFAULT_STATE, group: false }, 1)
  const featuredIds = featuredConcertIds(db)
  // The stats screen's band images and posters, as NAS files like every other image.
  const stats = Object.fromEntries(
    STATS_PERIODS.map((d) => {
      const st = tvStats(db, d)
      const top = st.top.map((t) => ({
        ...t,
        backdrop: snapshotArt(db, t.backdrop, files),
        posters: t.posters.map((u) => snapshotArt(db, u, files)).filter((u): u is string => u !== null),
      }))
      return [String(d), { ...st, top }]
    }),
  )
  // A show's picked cover and backdrop (spec 013), as NAS files like every other image.
  const playlists = tvPlaylists(db, true).map((p) => (p.cover || p.backdrop ? { ...p, cover: snapshotArt(db, p.cover ?? null, files), backdrop: snapshotArt(db, p.backdrop ?? null, files) } : p))
  return { catalog: { featuredId: featuredIds[0] ?? null, featuredIds, genres, sounds, shelves, concerts, playlists, stats }, files }
}
