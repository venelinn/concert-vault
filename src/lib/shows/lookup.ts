// "Look up descriptions" on a show's page (spec 013): TMDb's TV listing fills the show's overview and the
// episodes' descriptions that are still empty (never over the owner's or an NFO's). Sends only the show's
// name, then TMDb ids and season numbers (through src/lib/online/http.ts).

import { recomputeDerived } from "../db/concerts.ts"
import type { Db } from "../db/connection.ts"
import { getSettings } from "../db/settings.ts"
import { stmt } from "../db/statements.ts"
import { assertOnline } from "../online/http.ts"
import { tmdbTvShow, type TmdbTvEpisode } from "../online/providers.ts"
import { episodeTitle, numberedEpisode } from "./episodes.ts"
import { getShow, setShowFromTmdb } from "./repo.ts"
import { showView } from "./view.ts"

export type OurEpisode = { concertId: string; season: number; episode: number; name: string | null; numbered: boolean }

const STOP = new Set(["the", "of", "a", "an", "and", "in", "on", "to"])
const tokens = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, " and ")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !STOP.has(w))

/** How much two names share (0–1): words in common over the longer name's words ("The Doors" is not "The Doors Morrison Hotel"). */
export function nameScore(a: string, b: string): number {
  const x = new Set(tokens(a))
  const y = new Set(tokens(b))
  if (x.size === 0 || y.size === 0) return 0
  let common = 0
  for (const w of x) if (y.has(w)) common++
  return common / Math.max(x.size, y.size)
}

/**
 * Which TMDb episode each of ours is (pure): by name first (files named after the subject, like Classic
 * Albums', are numbered in name order, not TMDb's), then by season and number for files that carry one
 * (S01E03). Each TMDb episode is used once.
 */
export function matchEpisodes(ours: OurEpisode[], theirs: TmdbTvEpisode[]): Map<string, TmdbTvEpisode> {
  const out = new Map<string, TmdbTvEpisode>()
  const used = new Set<TmdbTvEpisode>()
  for (const e of ours) {
    if (!e.name) continue
    let best: TmdbTvEpisode | null = null
    let bestScore = 0.6
    for (const t of theirs) {
      const s = used.has(t) ? 0 : nameScore(e.name, t.name)
      if (s > bestScore) [best, bestScore] = [t, s]
    }
    if (best) {
      out.set(e.concertId, best)
      used.add(best)
    }
  }
  for (const e of ours) {
    if (out.has(e.concertId) || !e.numbered) continue
    const t = theirs.find((x) => !used.has(x) && x.season === e.season && x.episode === e.episode)
    if (t) {
      out.set(e.concertId, t)
      used.add(t)
    }
  }
  return out
}

/** Looks the show up and fills what's empty; answers how many episode descriptions were added. */
export async function lookUpShow(db: Db, showId: string): Promise<{ found: boolean; filled: number }> {
  // Also names episodes that only have a number ("Into The Void – Episode 3" → "Into The Void: Randy Rhoads").
  assertOnline()
  const key = getSettings(db).tmdb_api_key
  if (!key) throw new Error("noTmdbKey")
  const show = getShow(db, showId)
  const view = showView(db, showId)
  if (!show || !view) return { found: false, filled: 0 }
  const file = stmt(db, "SELECT rel_path FROM media_file WHERE concert_id = ? ORDER BY rel_path LIMIT 1")
  const ours = view.episodes.map((e) => {
    const rel = (file.get(e.concertId) as { rel_path: string } | undefined)?.rel_path ?? ""
    return { concertId: e.concertId, season: e.season, episode: e.episode, name: e.name, numbered: numberedEpisode(rel.split("/").pop() ?? "") !== null }
  })
  // Files named after their subject (Classic Albums) can be any season on TMDb: look at all of them.
  const tv = await tmdbTvShow(key, show.name, ours.every((e) => e.numbered) ? ours.map((e) => e.season) : "all")
  if (!tv) return { found: false, filled: 0 }
  setShowFromTmdb(db, showId, tv.id, tv.overview)
  let filled = 0
  const fill = stmt(db, "UPDATE concert SET plot = ? WHERE id = ? AND (plot IS NULL OR plot = '')")
  const rename = stmt(db, "UPDATE concert SET title = ? WHERE id = ? AND title = ?")
  const byId = new Map(ours.map((e) => [e.concertId, e]))
  for (const [concertId, t] of matchEpisodes(ours, tv.episodes)) {
    if (t.overview && Number(fill.run(t.overview, concertId).changes) > 0) filled++
    const e = byId.get(concertId)
    if (e && !e.name && t.name && !/^episode \d+$/i.test(t.name.trim())) {
      const numbered = episodeTitle({ show: show.name, season: e.season, episode: e.episode, subject: null, artist: null })
      const named = episodeTitle({ show: show.name, season: e.season, episode: e.episode, subject: t.name.trim(), artist: null })
      if (Number(rename.run(named, concertId, numbered).changes) > 0) recomputeDerived(db, concertId)
    }
  }
  return { found: true, filled }
}
