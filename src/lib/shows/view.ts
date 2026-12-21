// What the Documentaries pages show (spec 013 FR-003): shows as cards, a show's episodes in order with
// what's been watched and the episode to play next, and the documentary films that aren't episodes.

import { backdropsFor, postersFor, type ArtworkView } from "../artwork/repo.ts"
import type { Db } from "../db/connection.ts"
import { progressMap } from "../db/progress.ts"
import { stmt } from "../db/statements.ts"
import { pickedShowArt } from "./art.ts"
import { getShow, listShows, showEpisodesOf } from "./repo.ts"

export type ShowCard = {
  id: string
  name: string
  episodes: number
  seasons: number
  seconds: number
  /** Up to four episode posters, first episodes first. */
  covers: ArtworkView[]
}

export type EpisodeView = {
  concertId: string
  season: number
  episode: number
  /** The episode's own name ("Madonna"), without the show's name in front; null when it only has a number. */
  name: string | null
  /** For the episode's page link (concertHref). */
  concert: { id: string; artist: string | null; title: string | null; date: string | null; venue: string | null }
  poster: ArtworkView | null
  /** A wide frame for the episode's row (its backdrop). */
  still: ArtworkView | null
  /** What the episode is about. */
  plot: string | null
  seconds: number | null
  watched: boolean
  /** Share played, 0–1, for an episode started but not finished. */
  progress: number | null
}

export type ShowView = {
  id: string
  name: string
  plot: string | null
  /** Behind the header: the next episode's backdrop, else the first one found. */
  backdrop: ArtworkView | null
  /** "2020" or "2018–2020", from the episodes' dates. */
  years: string | null
  episodes: EpisodeView[]
  seasons: number
  seconds: number
  covers: ArtworkView[]
  /** The episode Play starts: the one in progress, else the first unwatched, else the first. */
  next: EpisodeView | null
}

type EpisodeConcert = EpisodeView["concert"] & { seconds: number | null; plot: string | null }

const concertStmt = (db: Db) =>
  stmt(
    db,
    `SELECT id, COALESCE(artist_override, scanned_artist) AS artist, title, COALESCE(date_override, scanned_date) AS date,
            NULLIF(COALESCE(venue_override, scanned_venue), '') AS venue, duration_seconds AS seconds,
            NULLIF(plot, '') AS plot
     FROM concert WHERE id = ?`,
  )

/** "The Story Of The Songs: Madonna" in "The Story Of The Songs" → "Madonna". */
export function episodeName(showName: string, title: string | null): string | null {
  if (!title) return null
  const t = title.trim()
  const lower = t.toLowerCase()
  const show = showName.trim().toLowerCase()
  if (lower.startsWith(show)) {
    const rest = t.slice(show.length).replace(/^\s*[:–—-]\s*/, "").trim()
    // "<Show> – Episode 3": only a number, no name of its own.
    if (!rest || /^(season \d+, )?episode \d+$/i.test(rest)) return null
    return rest
  }
  return t
}

/** The episode Play starts (pure): in progress first, then the first unwatched, then the first. */
export function nextEpisode<T extends Pick<EpisodeView, "watched" | "progress">>(episodes: T[]): T | null {
  return episodes.find((e) => e.progress !== null) ?? episodes.find((e) => !e.watched) ?? episodes[0] ?? null
}

export function showCards(db: Db): ShowCard[] {
  const get = concertStmt(db)
  return listShows(db).map((s) => {
    const ids = showEpisodesOf(db, s.id).map((e) => e.concertId)
    const posters = postersFor(db, ids.slice(0, 4))
    // The owner's cover (Show images), else a 2×2 of the first episodes' posters.
    const cover = pickedShowArt(db, s.id).poster
    return {
      id: s.id,
      name: s.name,
      episodes: s.episodes,
      seasons: s.seasons,
      seconds: ids.reduce((n, id) => n + ((get.get(id) as EpisodeConcert | undefined)?.seconds ?? 0), 0),
      covers: cover ? [cover] : ids.slice(0, 4).map((id) => posters.get(id)).filter((p): p is ArtworkView => Boolean(p)),
    }
  })
}

export function showView(db: Db, id: string): ShowView | null {
  const show = getShow(db, id)
  if (!show) return null
  const rows = showEpisodesOf(db, id)
  const ids = rows.map((r) => r.concertId)
  const posters = postersFor(db, ids)
  const backdrops = backdropsFor(db, ids)
  const progress = progressMap(db)
  const get = concertStmt(db)
  const episodes: EpisodeView[] = []
  for (const r of rows) {
    const c = get.get(r.concertId) as EpisodeConcert | undefined
    if (!c) continue
    const { seconds, plot, ...concert } = c
    const p = progress.get(r.concertId)
    const share = p && !p.watched && p.durationSeconds ? p.playedSeconds / p.durationSeconds : null
    episodes.push({
      concertId: r.concertId,
      season: r.season,
      episode: r.episode,
      name: episodeName(show.name, c.title),
      concert,
      poster: posters.get(r.concertId) ?? null,
      still: backdrops.get(r.concertId) ?? null,
      plot,
      seconds,
      watched: p?.watched ?? false,
      progress: share !== null && share > 0.01 ? Math.min(share, 1) : null,
    })
  }
  const next = nextEpisode(episodes)
  const picked = pickedShowArt(db, id)
  const years = [...new Set(episodes.map((e) => e.concert.date?.slice(0, 4)).filter((y): y is string => Boolean(y)))].sort()
  return {
    id: show.id,
    name: show.name,
    plot: show.plot,
    backdrop: picked.backdrop ?? next?.still ?? episodes.find((e) => e.still)?.still ?? null,
    years: years.length === 0 ? null : years.length === 1 ? years[0] : `${years[0]}–${years[years.length - 1]}`,
    episodes,
    seasons: new Set(episodes.map((e) => e.season)).size,
    seconds: episodes.reduce((n, e) => n + (e.seconds ?? 0), 0),
    covers: picked.poster ? [picked.poster] : episodes.slice(0, 4).map((e) => e.poster).filter((p): p is ArtworkView => Boolean(p)),
    next,
  }
}

/** Documentaries and movies that aren't an episode of a show, present ones, newest first. */
export function documentaryFilmIds(db: Db): string[] {
  return (
    stmt(
      db,
      `SELECT c.id FROM concert c
       WHERE c.content_type = 'film' AND c.status = 'present'
         AND NOT EXISTS (SELECT 1 FROM show_episode e WHERE e.concert_id = c.id)
       ORDER BY c.sort_date DESC, c.id`,
    ).all() as { id: string }[]
  ).map((r) => r.id)
}
