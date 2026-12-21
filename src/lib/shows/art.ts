// "Show images" (spec 013), like a band's: the show's cover (its card in Documentaries and on the TV)
// and backdrop (behind its page) are picked from its episodes' images or the show's own (uploaded, or
// from TMDb), or left automatic (a 2×2 of episode posters; the next episode's frame).

import { randomUUID } from "node:crypto"
import { onlyCached, toView, type ArtworkView } from "../artwork/repo.ts"
import { processImage, removeCached, saveOriginal } from "../artwork/process.ts"
import { nowIso, type Db } from "../db/connection.ts"
import { stmt } from "../db/statements.ts"

export type ShowUse = "photo" | "backdrop"
export const SHOW_USES: readonly ShowUse[] = ["photo", "backdrop"]
/** "photo" is the band modal's name for the card image; for a show it's the cover (a poster). */
export const SHOW_ROLE: Record<ShowUse, "poster" | "backdrop"> = { photo: "poster", backdrop: "backdrop" }
const COLUMN: Record<ShowUse, string> = { photo: "poster_artwork_id", backdrop: "backdrop_artwork_id" }

type OwnRow = { id: string; show_id: string; origin: "manual" | "online"; role: "poster" | "backdrop"; source_ref: string; cache_key: string; placeholder: string; dominant_color: string }

export type ShowArtOption = { view: ArtworkView; from: "show" | "episode"; concertId: string | null; origin: string; sourceRef: string }

/** The show's own images, then its episodes' (owner's and online first), for one use. */
export function showArtOptions(db: Db, showId: string, use: ShowUse): ShowArtOption[] {
  const role = SHOW_ROLE[use]
  type Maybe = Omit<ShowArtOption, "view"> & { view: ArtworkView | null }
  const own = (stmt(db, "SELECT * FROM show_artwork WHERE show_id = ? AND role = ? ORDER BY created_at DESC").all(showId, role) as OwnRow[]).map((r): Maybe => ({
    view: onlyCached(toView({ id: r.id, placeholder: r.placeholder, dominant_color: r.dominant_color, origin: r.origin, role: r.role })),
    from: "show" as const,
    concertId: null,
    origin: r.origin,
    sourceRef: r.source_ref,
  }))
  const episodes = (
    stmt(
      db,
      `SELECT a.id, a.placeholder, a.dominant_color, a.origin, a.role, a.concert_id, a.source_ref FROM artwork a
       JOIN show_episode e ON e.concert_id = a.concert_id
       WHERE e.show_id = ? AND a.role = ?
       ORDER BY e.season, e.episode, CASE a.origin WHEN 'manual' THEN 0 WHEN 'online' THEN 1 WHEN 'folder' THEN 2 WHEN 'embedded' THEN 3 ELSE 4 END, a.rank`,
    ).all(showId, role) as { id: string; placeholder: string; dominant_color: string; origin: "manual"; role: "poster"; concert_id: string; source_ref: string }[]
  ).map((r): Maybe => ({ view: onlyCached(toView(r)), from: "episode" as const, concertId: r.concert_id, origin: r.origin, sourceRef: r.source_ref }))
  return [...own, ...episodes].filter((o): o is ShowArtOption => o.view !== null)
}

/** The owner's picks, or null for automatic. */
export function showArtPicks(db: Db, showId: string): { photo: string | null; backdrop: string | null } {
  const r = stmt(db, "SELECT poster_artwork_id AS photo, backdrop_artwork_id AS backdrop FROM show WHERE id = ?").get(showId) as { photo: string | null; backdrop: string | null } | undefined
  return r ?? { photo: null, backdrop: null }
}

/** Picks an image (of the show or one of its episodes) for a use, or clears the pick with null. */
export function chooseShowArt(db: Db, showId: string, use: ShowUse, artworkId: string | null): boolean {
  if (artworkId && !showArtOptions(db, showId, use).some((o) => o.view.id === artworkId)) return false
  return Number(stmt(db, `UPDATE show SET ${COLUMN[use]} = ?, updated_at = ? WHERE id = ?`).run(artworkId, nowIso(), showId).changes) > 0
}

/** Stores an image as the show's own (fitted for the use) and puts it in use. */
export async function addShowArt(db: Db, showId: string, use: ShowUse, bytes: Uint8Array, origin: "manual" | "online", sourceRef: string): Promise<string> {
  const role = SHOW_ROLE[use]
  const known = origin === "online" ? (stmt(db, "SELECT id FROM show_artwork WHERE show_id = ? AND origin = 'online' AND role = ? AND source_ref = ?").get(showId, role, sourceRef) as { id: string } | undefined) : undefined
  const id = known?.id ?? randomUUID()
  const p = await processImage(bytes, role, id)
  if (origin === "manual") await saveOriginal(id, bytes)
  if (known) {
    stmt(db, "UPDATE show_artwork SET width = ?, height = ?, fit = ?, dominant_color = ?, placeholder = ? WHERE id = ?").run(p.width, p.height, p.fit ?? null, p.dominantColor, p.placeholder, id)
  } else {
    stmt(
      db,
      `INSERT INTO show_artwork (id, show_id, origin, role, source_ref, cache_key, width, height, fit, dominant_color, placeholder, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, showId, origin, role, sourceRef, id, p.width, p.height, p.fit ?? null, p.dominantColor, p.placeholder, nowIso())
  }
  stmt(db, `UPDATE show SET ${COLUMN[use]} = ?, updated_at = ? WHERE id = ?`).run(id, nowIso(), showId)
  return id
}

/** Removes one of the show's own images (and its pick). */
export async function removeShowArt(db: Db, showId: string, artworkId: string): Promise<boolean> {
  const row = stmt(db, "SELECT cache_key FROM show_artwork WHERE id = ? AND show_id = ?").get(artworkId, showId) as { cache_key: string } | undefined
  if (!row) return false
  stmt(db, "DELETE FROM show_artwork WHERE id = ?").run(artworkId)
  stmt(db, "UPDATE show SET poster_artwork_id = NULLIF(poster_artwork_id, ?), backdrop_artwork_id = NULLIF(backdrop_artwork_id, ?) WHERE id = ?").run(artworkId, artworkId, showId)
  await removeCached(row.cache_key)
  return true
}

/** The picked images, when they still exist (an episode's image goes with the episode). */
export function pickedShowArt(db: Db, showId: string): { poster: ArtworkView | null; backdrop: ArtworkView | null } {
  const picks = showArtPicks(db, showId)
  const find = (use: ShowUse, id: string | null) => (id ? (showArtOptions(db, showId, use).find((o) => o.view.id === id)?.view ?? null) : null)
  return { poster: find("photo", picks.photo), backdrop: find("backdrop", picks.backdrop) }
}
