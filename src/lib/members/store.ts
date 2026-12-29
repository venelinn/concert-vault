// A band's members in the database (spec 017 data-model.md `band_member`): read them for pages and the
// TV, and save a fetched list (an upsert that keeps ids and photos, or a full replace on re-identify).

import { randomUUID } from "node:crypto"
import { nowIso, transaction, type Db } from "../db/connection.ts"
import { stmt } from "../db/statements.ts"
import { removeCached, type Processed } from "../artwork/process.ts"
import { memberPhotoView, type ArtworkView, type MemberPhotoRow } from "../artwork/repo.ts"
import { sortMembers, type MemberFacts, type Span } from "./lineup.ts"
import { isOwnerChoice, photoOrigin, PHOTO_MANUAL, PHOTO_REMOVED, WIKIPEDIA_PREFIX, type PhotoOrigin } from "./parse.ts"

export type Member = MemberFacts & {
  id: string
  musicbrainzId: string
  roles: string[]
  photo: ArtworkView | null
  /** Where the photo comes from (or would: a Commons file not downloaded yet), for Member photos. */
  photoOrigin: PhotoOrigin
}

/** A member as fetched from MusicBrainz (and Wikidata for the photo). */
export type IncomingMember = {
  musicbrainzId: string
  name: string
  roles: string[]
  founder: boolean
  spans: Span[]
  wikidataId: string | null
  /** The decoded Commons file name of the portrait, or null. */
  photoSource: string | null
}

type Row = MemberPhotoRow & { artist_key: string; musicbrainz_id: string; wikidata_id: string | null; name: string; roles: string; founder: number; spans: string; sort_order: number }

function parseList<T>(json: string, fallback: T): T {
  try {
    return JSON.parse(json) as T
  } catch {
    return fallback
  }
}

function toMember(r: Row): Member {
  return {
    id: r.id,
    musicbrainzId: r.musicbrainz_id,
    name: r.name,
    roles: parseList<string[]>(r.roles, []),
    founder: r.founder === 1,
    spans: parseList<Span[]>(r.spans, []),
    photo: memberPhotoView(r),
    photoOrigin: photoOrigin(r.photo_source),
  }
}

/** The band's members in display order (data-model.md `band_member.sort_order`). */
export function membersFor(db: Db, artistKey: string | null): Member[] {
  if (!artistKey) return []
  return (stmt(db, "SELECT * FROM band_member WHERE artist_key = ? ORDER BY sort_order").all(artistKey) as Row[]).map(toMember)
}

/** Members of several bands at once, by artist key. */
export function membersByArtist(db: Db, artistKeys: string[]): Map<string, Member[]> {
  const out = new Map<string, Member[]>()
  for (const key of new Set(artistKeys)) out.set(key, membersFor(db, key))
  return out
}

/** Deletes all of a band's members and their cached photos (re-identify, FR-005). */
export async function deleteMembers(db: Db, artistKey: string): Promise<void> {
  const rows = stmt(db, "SELECT photo_cache_key FROM band_member WHERE artist_key = ?").all(artistKey) as { photo_cache_key: string | null }[]
  stmt(db, "DELETE FROM band_member WHERE artist_key = ?").run(artistKey)
  for (const r of rows) if (r.photo_cache_key) await removeCached(r.photo_cache_key)
}

/**
 * Saves a fetched members list. An upsert on (artist_key, musicbrainz_id): a kept member keeps its id,
 * and its photo while the Commons file is the same; members no longer listed go, with their photos.
 * `replace` deletes everything first. Returns the members whose photo should be (re)downloaded.
 */
export async function saveMembers(
  db: Db,
  artistKey: string,
  incoming: IncomingMember[],
  options: { replace?: boolean; refreshPhotos?: boolean } = {},
): Promise<{ id: string; photoSource: string }[]> {
  if (options.replace) await deleteMembers(db, artistKey)
  const existing = new Map(
    (stmt(db, "SELECT * FROM band_member WHERE artist_key = ?").all(artistKey) as Row[]).map((r) => [r.musicbrainz_id, r]),
  )
  const sorted = sortMembers(incoming)
  const wanted = new Set(sorted.map((m) => m.musicbrainzId))
  const gone = [...existing.values()].filter((r) => !wanted.has(r.musicbrainz_id))
  const photos: { id: string; photoSource: string }[] = []
  const now = nowIso()

  transaction(db, () => {
    for (const r of gone) stmt(db, "DELETE FROM band_member WHERE id = ?").run(r.id)
    sorted.forEach((m, order) => {
      const old = existing.get(m.musicbrainzId)
      const id = old?.id ?? randomUUID()
      // The owner's upload or removal always stays; so does a Wikipedia photo while Wikidata still has none.
      const keepSource = !!old && (isOwnerChoice(old.photo_source) || (!m.photoSource && !!old.photo_source?.startsWith(WIKIPEDIA_PREFIX)))
      const keepPhoto = keepSource || (!!old?.photo_cache_key && old.photo_source === m.photoSource)
      if (old) {
        if (keepPhoto) {
          stmt(db, "UPDATE band_member SET wikidata_id = ?, name = ?, roles = ?, founder = ?, spans = ?, sort_order = ?, fetched_at = ? WHERE id = ?").run(
            m.wikidataId, m.name, JSON.stringify(m.roles), m.founder ? 1 : 0, JSON.stringify(m.spans), order, now, id,
          )
        } else {
          // The Commons file is kept even before (or without) a download, so a failed one is tried again.
          stmt(
            db,
            `UPDATE band_member SET wikidata_id = ?, name = ?, roles = ?, founder = ?, spans = ?, sort_order = ?, fetched_at = ?,
               photo_source = ?, photo_cache_key = NULL, photo_width = NULL, photo_height = NULL, photo_placeholder = NULL, photo_color = NULL
             WHERE id = ?`,
          ).run(m.wikidataId, m.name, JSON.stringify(m.roles), m.founder ? 1 : 0, JSON.stringify(m.spans), order, now, m.photoSource, id)
        }
      } else {
        stmt(
          db,
          `INSERT INTO band_member (id, artist_key, musicbrainz_id, wikidata_id, name, roles, founder, spans, sort_order, fetched_at, photo_source)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(id, artistKey, m.musicbrainzId, m.wikidataId, m.name, JSON.stringify(m.roles), m.founder ? 1 : 0, JSON.stringify(m.spans), order, now, m.photoSource)
      }
      const source = keepSource ? old!.photo_source : m.photoSource
      const download = !!source && !isOwnerChoice(source) && source !== WIKIPEDIA_PREFIX
      if (download && (!keepPhoto || !old?.photo_cache_key || options.refreshPhotos)) photos.push({ id, photoSource: source! })
    })
  })

  for (const r of gone) if (r.photo_cache_key) await removeCached(r.photo_cache_key)
  // A replaced photo's old files: the cache key is the member id, so the new photo overwrites them.
  return photos
}

/** Stores a member's processed photo; its cache key is the member's id (research M5, M11). */
export function setMemberPhoto(db: Db, id: string, processed: Processed, photoSource: string): void {
  stmt(
    db,
    "UPDATE band_member SET photo_source = ?, photo_cache_key = ?, photo_width = ?, photo_height = ?, photo_placeholder = ?, photo_color = ? WHERE id = ?",
  ).run(photoSource, id, processed.width, processed.height, processed.placeholder, processed.dominantColor, id)
}

/** Members whose Commons portrait is known but not downloaded yet (a failed or throttled download). */
export function missingPhotos(db: Db, artistKey: string): { id: string; photoSource: string }[] {
  return (stmt(db, "SELECT id, photo_source FROM band_member WHERE artist_key = ? AND photo_source IS NOT NULL AND photo_source NOT IN ('manual', 'none', 'wikipedia:') AND photo_cache_key IS NULL ORDER BY sort_order").all(artistKey) as { id: string; photo_source: string }[]).map((r) => ({ id: r.id, photoSource: r.photo_source }))
}

/**
 * Bands the online job looks at again: a known portrait not downloaded yet, or a member with a Wikidata
 * item whose Wikipedia article hasn't been asked for a photo (M15).
 */
export function bandsMissingPhotos(db: Db): string[] {
  return (
    stmt(
      db,
      `SELECT DISTINCT artist_key FROM band_member WHERE photo_cache_key IS NULL
         AND ((photo_source IS NOT NULL AND photo_source NOT IN ('manual', 'none', 'wikipedia:')) OR (photo_source IS NULL AND wikidata_id IS NOT NULL))`,
    ).all() as { artist_key: string }[]
  ).map((r) => r.artist_key)
}

/**
 * Members whose Wikipedia article may have a photo: a Wikidata item, no photo and no Commons file.
 * `again` also takes those Wikipedia had none for before ("Update photos").
 */
export function wikipediaCandidates(db: Db, artistKey: string, again = false): { id: string; name: string; wikidataId: string }[] {
  return (
    stmt(
      db,
      `SELECT id, name, wikidata_id FROM band_member WHERE artist_key = ? AND wikidata_id IS NOT NULL AND photo_cache_key IS NULL
         AND (photo_source IS NULL OR (? = 1 AND photo_source = 'wikipedia:')) ORDER BY sort_order`,
    ).all(artistKey, again ? 1 : 0) as { id: string; name: string; wikidata_id: string }[]
  ).map((r) => ({ id: r.id, name: r.name, wikidataId: r.wikidata_id }))
}

/** Records where a member's photo comes from, before (or without) a download. */
export function setPhotoSource(db: Db, id: string, source: string | null): void {
  stmt(db, "UPDATE band_member SET photo_source = ? WHERE id = ?").run(source, id)
}

export type MemberRef = { id: string; artistKey: string; name: string }

export function memberById(db: Db, id: string): MemberRef | null {
  const r = stmt(db, "SELECT id, artist_key, name FROM band_member WHERE id = ?").get(id) as { id: string; artist_key: string; name: string } | undefined
  return r ? { id: r.id, artistKey: r.artist_key, name: r.name } : null
}

const CLEAR_PHOTO = "photo_cache_key = NULL, photo_width = NULL, photo_height = NULL, photo_placeholder = NULL, photo_color = NULL"

/** The owner's own photo of a member (cache key = member id, original kept for re-processing). */
export function setManualPhoto(db: Db, id: string, processed: Processed): void {
  setMemberPhoto(db, id, processed, PHOTO_MANUAL)
}

/** The owner takes a member's photo away: initials, and fetches leave it so. */
export async function removeMemberPhoto(db: Db, id: string): Promise<void> {
  stmt(db, `UPDATE band_member SET photo_source = ?, ${CLEAR_PHOTO} WHERE id = ?`).run(PHOTO_REMOVED, id)
  await removeCached(id)
}

/** Undoes the owner's choice: the next update looks the photo up online again. */
export async function resetMemberPhoto(db: Db, id: string): Promise<void> {
  stmt(db, `UPDATE band_member SET photo_source = NULL, ${CLEAR_PHOTO} WHERE id = ?`).run(id)
  await removeCached(id)
}
