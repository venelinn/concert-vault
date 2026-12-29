// Artwork rows (data-model.md `artwork`) and poster/backdrop resolution for pages and lists.

import { randomUUID } from "node:crypto"
import { nowIso, type Db } from "../db/connection.ts"
import { stmt } from "../db/statements.ts"
import { chooseArtwork, type ArtworkOrigin, type ArtworkRef, type Role } from "./choose.ts"
import { existingCachePath, type Processed } from "./process.ts"

export type ArtworkRow = ArtworkRef & {
  source_ref: string
  source_size: number | null
  source_mtime: string | null
  cache_key: string
  width: number
  height: number
  dominant_color: string
  placeholder: string
  created_at: string
  /** How the source was fitted to its slot; null for images stored before this existed. */
  fit: "crop" | "fill" | null
  /** Spec 009: the measurement of the cached image as a backdrop (JSON), and the owner's "keep this one". */
  backdrop_check: string | null
  kept_backdrop: number
}

/** What the UI needs to render an image without layout shift. */
export type ArtworkView = {
  id: string
  /** Changes whenever the image is re-processed; appended to the URL to bust the immutable cache. */
  version: string
  placeholder: string
  dominantColor: string
  origin: ArtworkOrigin
  role: Role
}

/** Short stable hash of the placeholder (which changes with the image). */
export function versionOf(placeholder: string): string {
  let h = 0
  for (let i = 0; i < placeholder.length; i++) h = (Math.imul(31, h) + placeholder.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}

export function toView(row: Pick<ArtworkRow, "id" | "placeholder" | "dominant_color" | "origin" | "role">): ArtworkView {
  return {
    id: row.id,
    version: versionOf(row.placeholder),
    placeholder: row.placeholder,
    dominantColor: row.dominant_color,
    origin: row.origin,
    role: row.role,
  }
}

export function findConcertArtwork(db: Db, concertId: string, origin: ArtworkOrigin, sourceRef: string, role: Role): ArtworkRow | undefined {
  return stmt(db, "SELECT * FROM artwork WHERE concert_id = ? AND origin = ? AND source_ref = ? AND role = ?").get(
    concertId,
    origin,
    sourceRef,
    role,
  ) as ArtworkRow | undefined
}

export function listConcertArtwork(db: Db, concertId: string): ArtworkRow[] {
  return stmt(db, "SELECT * FROM artwork WHERE concert_id = ? ORDER BY role, origin, rank").all(concertId) as ArtworkRow[]
}

export function listArtworkFor(db: Db, concertId: string, artistKey: string | null): ArtworkRow[] {
  return stmt(db, "SELECT * FROM artwork WHERE concert_id = ? OR (artist_key IS NOT NULL AND artist_key = ?)").all(
    concertId,
    artistKey,
  ) as ArtworkRow[]
}

export function getArtwork(db: Db, id: string): ArtworkRow | undefined {
  return (stmt(db, "SELECT * FROM artwork WHERE id = ?").get(id) as ArtworkRow | undefined) ?? showArtwork(db, id) ?? memberPhoto(db, id)
}

/** The band_member columns a photo needs (spec 017). */
export type MemberPhotoRow = { id: string; photo_source: string | null; photo_cache_key: string | null; photo_width: number | null; photo_height: number | null; photo_placeholder: string | null; photo_color: string | null; fetched_at: string }

/**
 * A band member's photo (spec 017 M5) in the artwork row's shape, so /art, the TV API and the NAS copy
 * serve it alike. Callers of getArtwork only read the cache key and sizes; the role says "poster" because
 * the row type has no portrait role (the image itself is the square `portrait` shape).
 */
function memberPhoto(db: Db, id: string): ArtworkRow | undefined {
  const r = stmt(db, "SELECT id, photo_source, photo_cache_key, photo_width, photo_height, photo_placeholder, photo_color, fetched_at FROM band_member WHERE id = ?").get(id) as MemberPhotoRow | undefined
  if (!r?.photo_cache_key) return undefined
  return {
    id: r.id, concert_id: null, artist_key: null, origin: "online", role: "poster", rank: 0,
    source_ref: r.photo_source ?? "", source_size: null, source_mtime: null, cache_key: r.photo_cache_key,
    width: r.photo_width ?? 0, height: r.photo_height ?? 0, dominant_color: r.photo_color ?? "#000000",
    placeholder: r.photo_placeholder ?? "", created_at: r.fetched_at, fit: "crop", backdrop_check: null, kept_backdrop: 0,
  }
}

/** A member's photo for the UI (`/art/<id>/<size>?v=…`), or null when the member has none. */
export function memberPhotoView(r: MemberPhotoRow): ArtworkView | null {
  if (!r.photo_cache_key || !r.photo_placeholder) return null
  return toView({ id: r.id, placeholder: r.photo_placeholder, dominant_color: r.photo_color ?? "#000000", origin: "online", role: "poster" })
}

/** A show's own image (spec 013, table show_artwork) in the artwork row's shape, so /art and the TV copy serve it alike. */
function showArtwork(db: Db, id: string): ArtworkRow | undefined {
  const r = stmt(db, "SELECT * FROM show_artwork WHERE id = ?").get(id) as
    | { id: string; origin: ArtworkOrigin; role: Role; source_ref: string; cache_key: string; width: number; height: number; fit: "crop" | "fill" | null; dominant_color: string; placeholder: string; created_at: string }
    | undefined
  if (!r) return undefined
  return {
    id: r.id, concert_id: null, artist_key: null, origin: r.origin, role: r.role, rank: 0,
    source_ref: r.source_ref, source_size: null, source_mtime: null, cache_key: r.cache_key, width: r.width, height: r.height,
    dominant_color: r.dominant_color, placeholder: r.placeholder, created_at: r.created_at, fit: r.fit, backdrop_check: null, kept_backdrop: 0,
  }
}

/** Inserts or refreshes concert artwork, keeping the id (and so the cache key) stable. */
export function upsertConcertArtwork(
  db: Db,
  input: {
    concertId: string
    origin: ArtworkOrigin
    role: Role
    sourceRef: string
    sourceSize: number | null
    sourceMtime: string | null
    rank: number
    id?: string
  },
  processed: Processed,
): string {
  const existing = findConcertArtwork(db, input.concertId, input.origin, input.sourceRef, input.role)
  const id = existing?.id ?? input.id ?? randomUUID()
  if (existing) {
    stmt(
      db,
      `UPDATE artwork SET source_size = ?, source_mtime = ?, width = ?, height = ?, dominant_color = ?, placeholder = ?, rank = ?, fit = ?
       WHERE id = ?`,
    ).run(input.sourceSize, input.sourceMtime, processed.width, processed.height, processed.dominantColor, processed.placeholder, input.rank, processed.fit ?? null, id)
  } else {
    stmt(
      db,
      `INSERT INTO artwork (id, concert_id, artist_key, origin, role, source_ref, source_size, source_mtime, cache_key,
         width, height, dominant_color, placeholder, rank, created_at, fit)
       VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      input.concertId,
      input.origin,
      input.role,
      input.sourceRef,
      input.sourceSize,
      input.sourceMtime,
      id,
      processed.width,
      processed.height,
      processed.dominantColor,
      processed.placeholder,
      input.rank,
      nowIso(),
      processed.fit ?? null,
    )
  }
  return id
}

/** Inserts or refreshes artist-owned artwork (online band photo, fanart, logo). */
export function upsertArtistArtwork(
  db: Db,
  input: { artistKey: string; origin: ArtworkOrigin; role: Role; sourceRef: string; id: string },
  processed: Processed,
): string {
  // The caller processed the image into the cache under `input.id`; the row MUST use that id as its
  // cache key, or the image can't be found (this was the "broken band images" bug).
  const existing = stmt(db, "SELECT id FROM artwork WHERE artist_key = ? AND origin = ? AND role = ?").get(input.artistKey, input.origin, input.role) as
    | { id: string }
    | undefined
  if (existing && existing.id !== input.id) stmt(db, "DELETE FROM artwork WHERE id = ?").run(existing.id)
  const id = input.id
  if (existing && existing.id === id) {
    stmt(db, "UPDATE artwork SET source_ref = ?, width = ?, height = ?, dominant_color = ?, placeholder = ?, fit = ? WHERE id = ?").run(
      input.sourceRef, processed.width, processed.height, processed.dominantColor, processed.placeholder, processed.fit ?? null, id,
    )
  } else {
    stmt(
      db,
      `INSERT INTO artwork (id, concert_id, artist_key, origin, role, source_ref, source_size, source_mtime, cache_key,
         width, height, dominant_color, placeholder, rank, created_at)
       VALUES (?, NULL, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, 0, ?)`,
    ).run(id, input.artistKey, input.origin, input.role, input.sourceRef, id, processed.width, processed.height, processed.dominantColor, processed.placeholder, nowIso())
    stmt(db, "UPDATE artwork SET fit = ? WHERE id = ?").run(processed.fit ?? null, id)
  }
  return id
}

/**
 * Replaces an artist's online images for one role with `items` (best first), keeping ids (and cached
 * files) for images that are still there. Used for fanart.tv, which offers several backgrounds per band.
 * Returns the ids of rows that were dropped, with their cache keys, for cleanup.
 */
export function replaceArtistOnlineSet(
  db: Db,
  artistKey: string,
  role: Role,
  items: { sourceRef: string; id: string; processed: Processed }[],
): { id: string; cache_key: string }[] {
  const keep = new Set<string>()
  items.forEach((item, rank) => {
    const existing = stmt(db, "SELECT id FROM artwork WHERE artist_key = ? AND origin = 'online' AND role = ? AND source_ref = ?").get(artistKey, role, item.sourceRef) as
      | { id: string }
      | undefined
    const p = item.processed
    if (existing) {
      stmt(db, "UPDATE artwork SET width = ?, height = ?, dominant_color = ?, placeholder = ?, fit = ?, rank = ? WHERE id = ?").run(p.width, p.height, p.dominantColor, p.placeholder, p.fit, rank, existing.id)
      keep.add(existing.id)
    } else {
      stmt(
        db,
        `INSERT INTO artwork (id, concert_id, artist_key, origin, role, source_ref, source_size, source_mtime, cache_key,
           width, height, dominant_color, placeholder, rank, created_at, fit)
         VALUES (?, NULL, ?, 'online', ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(item.id, artistKey, role, item.sourceRef, item.id, p.width, p.height, p.dominantColor, p.placeholder, rank, nowIso(), p.fit)
      keep.add(item.id)
    }
  })
  // An image picked in Band images stays, even when the next fetch no longer lists it.
  const picked = stmt(db, "SELECT photo_artwork_id, backdrop_artwork_id FROM artist_lookup WHERE artist_key = ?").get(artistKey) as
    | { photo_artwork_id: string | null; backdrop_artwork_id: string | null }
    | undefined
  for (const id of [picked?.photo_artwork_id, picked?.backdrop_artwork_id]) if (id) keep.add(id)
  const stale = (stmt(db, "SELECT id, cache_key FROM artwork WHERE artist_key = ? AND origin = 'online' AND role = ?").all(artistKey, role) as { id: string; cache_key: string }[]).filter(
    (r) => !keep.has(r.id),
  )
  for (const r of stale) stmt(db, "DELETE FROM artwork WHERE id = ?").run(r.id)
  return stale
}

/**
 * Adds one online band image (picked in Band images) next to the fetched set, or refreshes it when the
 * same image is already stored. Returns its id.
 */
export function addArtistOnlineImage(db: Db, input: { artistKey: string; role: Role; sourceRef: string; id: string }, p: Processed): string {
  const existing = stmt(db, "SELECT id FROM artwork WHERE artist_key = ? AND origin = 'online' AND role = ? AND source_ref = ?").get(input.artistKey, input.role, input.sourceRef) as
    | { id: string }
    | undefined
  if (existing) {
    stmt(db, "UPDATE artwork SET width = ?, height = ?, dominant_color = ?, placeholder = ?, fit = ? WHERE id = ?").run(p.width, p.height, p.dominantColor, p.placeholder, p.fit, existing.id)
    return existing.id
  }
  const rank = (stmt(db, "SELECT COALESCE(MAX(rank), -1) + 1 AS next FROM artwork WHERE artist_key = ? AND origin = 'online' AND role = ?").get(input.artistKey, input.role) as { next: number }).next
  stmt(
    db,
    `INSERT INTO artwork (id, concert_id, artist_key, origin, role, source_ref, source_size, source_mtime, cache_key,
       width, height, dominant_color, placeholder, rank, created_at, fit)
     VALUES (?, NULL, ?, 'online', ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(input.id, input.artistKey, input.role, input.sourceRef, input.id, p.width, p.height, p.dominantColor, p.placeholder, rank, nowIso(), p.fit)
  return input.id
}

/** The artist's logo (FR-053): manual first, then online. */
export function artistLogo(db: Db, artistKey: string | null): ArtworkView | null {
  if (!artistKey) return null
  const row = stmt(
    db,
    "SELECT * FROM artwork WHERE artist_key = ? AND role = 'logo' ORDER BY CASE origin WHEN 'manual' THEN 0 ELSE 1 END, rank LIMIT 1",
  ).get(artistKey) as ArtworkRow | undefined
  return row ? toView(row) : null
}

/** Deletes a concert's local artwork rows not in `keepIds`; returns their cache keys for cleanup. */
export function pruneLocalArtwork(db: Db, concertId: string, keepIds: Set<string>): string[] {
  const rows = stmt(
    db,
    "SELECT id, cache_key FROM artwork WHERE concert_id = ? AND origin IN ('folder', 'embedded', 'video_frame')",
  ).all(concertId) as { id: string; cache_key: string }[]
  const stale = rows.filter((r) => !keepIds.has(r.id))
  const del = stmt(db, "DELETE FROM artwork WHERE id = ?")
  for (const r of stale) del.run(r.id)
  return stale.map((r) => r.cache_key)
}

/** Resolves poster + backdrop views for one concert (detail page). */
export function resolveConcertArt(
  db: Db,
  concert: { id: string; artist_key: string | null; poster_artwork_id: string | null; backdrop_artwork_id: string | null },
): { poster: ArtworkView | null; backdrop: ArtworkView | null } {
  const rows = listArtworkFor(db, concert.id, concert.artist_key)
  const pick = (role: "poster" | "backdrop", chosen: string | null) => {
    const ref = chooseArtwork(rows, role, chosen, concert.id, concert.artist_key)
    const row = ref ? rows.find((r) => r.id === ref.id) : undefined
    return row ? toView(row) : null
  }
  return { poster: pick("poster", concert.poster_artwork_id), backdrop: pick("backdrop", concert.backdrop_artwork_id) }
}

/**
 * Posters for many concerts in one query (no N+1): the owner's choice if set, else the best concert
 * artwork by origin/rank. (Artist-level online artwork joins in with the online-artwork tasks.)
 */
export function postersFor(db: Db, concertIds: string[]): Map<string, ArtworkView> {
  const out = new Map<string, ArtworkView>()
  if (concertIds.length === 0) return out
  const placeholders = concertIds.map(() => "?").join(",")
  const rows = db
    .prepare(
      `SELECT c.id AS concert_id, a.id, a.placeholder, a.dominant_color, a.origin, a.role
       FROM concert c
       JOIN artwork a ON a.id = COALESCE(
         (SELECT x.id FROM artwork x WHERE x.id = c.poster_artwork_id AND x.role = 'poster'),
         (SELECT x.id FROM artwork x
            WHERE x.role = 'poster' AND (x.concert_id = c.id OR (c.artist_key IS NOT NULL AND x.artist_key = c.artist_key))
            ORDER BY CASE
              WHEN x.concert_id IS NOT NULL AND x.origin = 'manual' THEN 0
              WHEN x.concert_id IS NOT NULL AND x.origin = 'folder' THEN 1
              WHEN x.concert_id IS NOT NULL AND x.origin = 'online' THEN 2
              WHEN x.concert_id IS NOT NULL AND x.origin = 'embedded' THEN 3
              WHEN x.concert_id IS NOT NULL AND x.origin = 'video_frame' THEN 4
              WHEN x.artist_key IS NOT NULL AND x.origin = 'manual' THEN 5
              ELSE 6 END, x.rank
            LIMIT 1))
       WHERE c.id IN (${placeholders})`,
    )
    .all(...concertIds) as { concert_id: string; id: string; placeholder: string; dominant_color: string; origin: ArtworkOrigin; role: Role }[]
  for (const r of rows) out.set(r.concert_id, toView(r))
  return out
}

/** Only returns a view whose cached image file exists (never render a broken image). */
/** Each concert's backdrop, in one query: the owner's pick, the concert's own images, then the band's. */
export function backdropsFor(db: Db, concertIds: string[]): Map<string, ArtworkView> {
  const out = new Map<string, ArtworkView>()
  if (concertIds.length === 0) return out
  const rows = db
    .prepare(
      `SELECT c.id AS concert_id, a.id, a.placeholder, a.dominant_color, a.origin, a.role
       FROM concert c
       JOIN artwork a ON a.id = COALESCE(
         (SELECT x.id FROM artwork x WHERE x.id = c.backdrop_artwork_id AND x.role = 'backdrop'),
         (SELECT x.id FROM artwork x
            WHERE x.role = 'backdrop' AND (x.concert_id = c.id OR (c.artist_key IS NOT NULL AND x.artist_key = c.artist_key))
            ORDER BY CASE
              WHEN x.concert_id IS NOT NULL AND x.origin = 'manual' THEN 0
              WHEN x.concert_id IS NOT NULL AND x.origin = 'folder' THEN 1
              WHEN x.concert_id IS NOT NULL AND x.origin = 'online' THEN 2
              WHEN x.artist_key IS NOT NULL THEN 3
              WHEN x.concert_id IS NOT NULL AND x.origin = 'embedded' THEN 4
              ELSE 5 END, x.rank
            LIMIT 1))
       WHERE c.id IN (${concertIds.map(() => "?").join(",")})`,
    )
    .all(...concertIds) as { concert_id: string; id: string; placeholder: string; dominant_color: string; origin: ArtworkOrigin; role: Role }[]
  for (const r of rows) out.set(r.concert_id, toView(r))
  return out
}

export function onlyCached(view: ArtworkView | null): ArtworkView | null {
  return view && existingCachePath(view.id, "sm") ? view : null
}

export type ArtistArt = { photo: ArtworkView | null; backdrop: ArtworkView | null; logo: ArtworkView | null }

/** Band photo / backdrop / logo for many artists in one query (manual before online). */
export function artistArtFor(db: Db, artistKeys: string[]): Map<string, ArtistArt> {
  const out = new Map<string, ArtistArt>()
  if (artistKeys.length === 0) return out
  const rows = db
    .prepare(
      `SELECT * FROM artwork WHERE artist_key IN (${artistKeys.map(() => "?").join(",")})
       ORDER BY CASE origin WHEN 'manual' THEN 0 ELSE 1 END, rank`,
    )
    .all(...artistKeys) as ArtworkRow[]
  for (const r of rows) {
    const key = r.artist_key as string
    const art = out.get(key) ?? { photo: null, backdrop: null, logo: null }
    const view = onlyCached(toView(r))
    if (r.role === "poster") art.photo ??= view
    if (r.role === "backdrop") art.backdrop ??= view
    if (r.role === "logo") art.logo ??= view
    out.set(key, art)
  }
  // The owner's picks win: any image of the band or of one of its concerts.
  const picks = db
    .prepare(
      `SELECT l.artist_key, p.id AS p_id, p.placeholder AS p_placeholder, p.dominant_color AS p_color, p.origin AS p_origin, p.role AS p_role,
              b.id AS b_id, b.placeholder AS b_placeholder, b.dominant_color AS b_color, b.origin AS b_origin, b.role AS b_role
       FROM artist_lookup l
       LEFT JOIN artwork p ON p.id = l.photo_artwork_id
       LEFT JOIN artwork b ON b.id = l.backdrop_artwork_id
       WHERE l.artist_key IN (${artistKeys.map(() => "?").join(",")}) AND (p.id IS NOT NULL OR b.id IS NOT NULL)`,
    )
    .all(...artistKeys) as { artist_key: string; [k: string]: string | null }[]
  for (const pick of picks) {
    const art = out.get(pick.artist_key) ?? { photo: null, backdrop: null, logo: null }
    const view = (prefix: "p" | "b") =>
      pick[`${prefix}_id`]
        ? onlyCached(toView({ id: pick[`${prefix}_id`] as string, placeholder: pick[`${prefix}_placeholder`] as string, dominant_color: pick[`${prefix}_color`] as string, origin: pick[`${prefix}_origin`] as ArtworkOrigin, role: pick[`${prefix}_role`] as Role }))
        : null
    art.photo = view("p") ?? art.photo
    art.backdrop = view("b") ?? art.backdrop
    out.set(pick.artist_key, art)
  }
  return out
}
