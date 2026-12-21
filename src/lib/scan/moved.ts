// Moved concerts: a concert marked missing whose files turned up somewhere else (another source, or
// renamed folders and files) is adopted by the new place, so it keeps its id and with it the owner's
// corrections, notes, artwork choices, My list, progress, viewings, playlists and series answers.
// Without this the new place is a brand-new concert and the old one stays "Missing".
//
// Same files = the same number of media files with exactly the same sizes in bytes (videos of gigabytes:
// in practice the same content, whatever they're called). Only a new concert the owner hasn't touched
// is folded in, and only when the match is one to one.

import type { Db } from "../db/connection.ts"
import { recomputeDerived } from "../db/concerts.ts"
import { stmt } from "../db/statements.ts"

/** Sorted file sizes ("1048576,2097152"); null without files or with an empty one. */
export function fingerprint(db: Db, concertId: string): string | null {
  const sizes = (stmt(db, "SELECT bytes FROM media_file WHERE concert_id = ? ORDER BY bytes").all(concertId) as { bytes: number }[]).map((r) => r.bytes)
  return sizes.length > 0 && sizes.every((b) => b > 0) ? sizes.join(",") : null
}

/** True when the owner has done nothing with this concert yet (a fresh scan result). */
function untouched(db: Db, id: string): boolean {
  const row = stmt(
    db,
    `SELECT artist_override IS NULL AND date_override IS NULL AND venue_override IS NULL AND city_override IS NULL
            AND notes = '' AND performers IS NULL AND match_pinned = 0
            AND NOT EXISTS (SELECT 1 FROM watchlist_entry WHERE concert_id = c.id)
            AND NOT EXISTS (SELECT 1 FROM playback_progress WHERE concert_id = c.id)
            AND NOT EXISTS (SELECT 1 FROM watch_session WHERE concert_id = c.id)
            AND NOT EXISTS (SELECT 1 FROM playlist_item WHERE concert_id = c.id)
            AND NOT EXISTS (SELECT 1 FROM concert_series WHERE concert_id = c.id)
            AND NOT EXISTS (SELECT 1 FROM chapter_review WHERE concert_id = c.id) AS fresh
     FROM concert c WHERE c.id = ?`,
  ).get(id) as { fresh: number } | undefined
  return row?.fresh === 1
}

export type MovedPair = { missingId: string; newId: string }

/** Missing concerts whose exact files are now a fresh concert elsewhere, one to one. */
export function findMoved(db: Db): MovedPair[] {
  const missing = (stmt(db, "SELECT id FROM concert WHERE status = 'missing'").all() as { id: string }[]).map((r) => r.id)
  if (missing.length === 0) return []
  const byPrint = (ids: string[]) => {
    const m = new Map<string, string[]>()
    for (const id of ids) {
      const fp = fingerprint(db, id)
      if (fp) m.set(fp, [...(m.get(fp) ?? []), id])
    }
    return m
  }
  const gone = byPrint(missing)
  const present = byPrint((stmt(db, "SELECT id FROM concert WHERE status = 'present'").all() as { id: string }[]).map((r) => r.id))
  const pairs: MovedPair[] = []
  for (const [fp, olds] of gone) {
    const news = present.get(fp) ?? []
    // Two copies either side: can't tell which is which, so leave it to the owner.
    if (olds.length === 1 && news.length === 1 && untouched(db, news[0])) pairs.push({ missingId: olds[0], newId: news[0] })
  }
  return pairs
}

/** The missing concert takes the new one's place (source, path, files, scanned details); the new one goes. */
export function adoptMoved(db: Db, { missingId, newId }: MovedPair): void {
  const n = stmt(db, "SELECT * FROM concert WHERE id = ?").get(newId) as Record<string, unknown> | undefined
  if (!n) return
  // Spec 013: a show link found for the new place carries over, unless the owner set one on the old item.
  const ownerLink = stmt(db, "SELECT 1 FROM show_episode WHERE concert_id = ? AND origin = 'owner'").get(missingId)
  if (!ownerLink) {
    stmt(db, "DELETE FROM show_episode WHERE concert_id = ? AND EXISTS (SELECT 1 FROM show_episode WHERE concert_id = ?)").run(missingId, newId)
    stmt(db, "UPDATE show_episode SET concert_id = ? WHERE concert_id = ?").run(missingId, newId)
  }
  stmt(db, "DELETE FROM media_file WHERE concert_id = ?").run(missingId)
  stmt(db, "UPDATE media_file SET concert_id = ? WHERE concert_id = ?").run(missingId, newId)
  stmt(db, "DELETE FROM concert WHERE id = ?").run(newId)
  stmt(
    db,
    `UPDATE concert SET source_id = ?, rel_path = ?, kind = ?, scanned_artist = ?, scanned_date = ?, scanned_venue = ?,
       scanned_city = ?, format = ?, media_type = ?, total_bytes = ?, duration_seconds = ?, quality = ?, status = 'present',
       scanned_at = ?
     WHERE id = ?`,
  ).run(
    n.source_id as string, n.rel_path as string, n.kind as string, n.scanned_artist as string | null, n.scanned_date as string | null,
    n.scanned_venue as string | null, n.scanned_city as string | null, n.format as string, n.media_type as string, n.total_bytes as number,
    n.duration_seconds as number | null, n.quality as string | null, n.scanned_at as string, missingId,
  )
  recomputeDerived(db, missingId)
}

/** Finds and adopts every moved concert; answers how many. Run after a sync, in a transaction. */
export function adoptAllMoved(db: Db): number {
  const pairs = findMoved(db)
  for (const p of pairs) adoptMoved(db, p)
  return pairs.length
}
