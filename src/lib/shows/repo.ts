// TV shows and their episodes (spec 013).

import { randomUUID } from "node:crypto"
import { nowIso, type Db } from "../db/connection.ts"
import { stmt } from "../db/statements.ts"

/** The show for a folder of a source, made on first sight. */
export function ensureShow(db: Db, sourceId: string, folder: string, name: string): string {
  const row = stmt(db, "SELECT id FROM show WHERE source_id = ? AND folder = ?").get(sourceId, folder) as { id: string } | undefined
  if (row) return row.id
  const id = randomUUID()
  const now = nowIso()
  stmt(db, "INSERT INTO show (id, name, source_id, folder, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)").run(id, name, sourceId, folder, now, now)
  return id
}

/** A show the owner makes by hand (no folder). */
export function createShow(db: Db, name: string): string {
  const id = randomUUID()
  const now = nowIso()
  stmt(db, "INSERT INTO show (id, name, source_id, folder, created_at, updated_at) VALUES (?, ?, NULL, NULL, ?, ?)").run(id, name, now, now)
  return id
}

/** Links an episode found from its folder; never over the owner's own choice. */
export function linkScannedEpisode(db: Db, concertId: string, showId: string, season: number, episode: number): void {
  const row = stmt(db, "SELECT origin FROM show_episode WHERE concert_id = ?").get(concertId) as { origin: string } | undefined
  if (row?.origin === "owner") return
  stmt(
    db,
    `INSERT INTO show_episode (concert_id, show_id, season, episode, origin) VALUES (?, ?, ?, ?, 'scan')
     ON CONFLICT (concert_id) DO UPDATE SET show_id = excluded.show_id, season = excluded.season, episode = excluded.episode`,
  ).run(concertId, showId, season, episode)
}

/** The owner marks an item as an episode (or, with null, as not one: kept as an owner row with no show). */
export function setOwnerEpisode(db: Db, concertId: string, ep: { showId: string; season: number; episode: number } | null): void {
  if (ep === null) {
    stmt(db, "DELETE FROM show_episode WHERE concert_id = ?").run(concertId)
    return
  }
  stmt(
    db,
    `INSERT INTO show_episode (concert_id, show_id, season, episode, origin) VALUES (?, ?, ?, ?, 'owner')
     ON CONFLICT (concert_id) DO UPDATE SET show_id = excluded.show_id, season = excluded.season, episode = excluded.episode, origin = 'owner'`,
  ).run(concertId, ep.showId, ep.season, ep.episode)
}

/** The show's tvshow.nfo plot (it wins over TMDb's overview: the owner's files come first). */
export function setShowPlotFromNfo(db: Db, showId: string, plot: string): void {
  stmt(db, "UPDATE show SET plot = ? WHERE id = ? AND plot IS NOT ?").run(plot, showId, plot)
}

/** TMDb's overview and id for a show, filling only what's empty. */
export function setShowFromTmdb(db: Db, showId: string, tmdbId: string, plot: string | null): void {
  stmt(db, "UPDATE show SET tmdb_id = ?, plot = COALESCE(plot, ?), updated_at = ? WHERE id = ?").run(tmdbId, plot, nowIso(), showId)
}

/** New episodes are Documentaries and get a title, unless the owner or a sidecar already set one. */
export function episodeDefaults(db: Db, concertId: string, title: string): void {
  stmt(db, "UPDATE concert SET content_type = 'film' WHERE id = ? AND content_type IS NULL").run(concertId)
  stmt(db, "UPDATE concert SET title = ? WHERE id = ? AND (title IS NULL OR title = '')").run(title, concertId)
}

/** Shows with no episodes left are removed. */
export function pruneEmptyShows(db: Db): number {
  return Number(stmt(db, "DELETE FROM show WHERE id NOT IN (SELECT DISTINCT show_id FROM show_episode)").run().changes)
}

export type ShowSummary = { id: string; name: string; episodes: number; seasons: number; firstConcertId: string | null }

export function listShows(db: Db): ShowSummary[] {
  return stmt(
    db,
    `SELECT s.id, s.name, COUNT(e.concert_id) AS episodes, COUNT(DISTINCT e.season) AS seasons,
            (SELECT e2.concert_id FROM show_episode e2 JOIN concert c2 ON c2.id = e2.concert_id
              WHERE e2.show_id = s.id ORDER BY e2.season, e2.episode LIMIT 1) AS firstConcertId
     FROM show s JOIN show_episode e ON e.show_id = s.id JOIN concert c ON c.id = e.concert_id AND c.status = 'present'
     GROUP BY s.id ORDER BY s.name COLLATE NOCASE`,
  ).all() as ShowSummary[]
}

export type EpisodeRow = { concertId: string; season: number; episode: number }

export function showEpisodesOf(db: Db, showId: string): EpisodeRow[] {
  return stmt(
    db,
    `SELECT e.concert_id AS concertId, e.season, e.episode FROM show_episode e JOIN concert c ON c.id = e.concert_id
     WHERE e.show_id = ? AND c.status = 'present' ORDER BY e.season, e.episode, c.rel_path`,
  ).all(showId) as EpisodeRow[]
}

export type ShowRow = { id: string; name: string; plot: string | null; tmdbId: string | null }

export function getShow(db: Db, id: string): ShowRow | null {
  return (stmt(db, "SELECT id, name, plot, tmdb_id AS tmdbId FROM show WHERE id = ?").get(id) as ShowRow | undefined) ?? null
}

/** The show an item belongs to, if any. */
export function episodeOf(db: Db, concertId: string): { showId: string; name: string; season: number; episode: number; origin: string } | null {
  return (
    (stmt(db, "SELECT e.show_id AS showId, s.name, e.season, e.episode, e.origin FROM show_episode e JOIN show s ON s.id = e.show_id WHERE e.concert_id = ?").get(concertId) as
      | { showId: string; name: string; season: number; episode: number; origin: string }
      | undefined) ?? null
  )
}
