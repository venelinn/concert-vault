// Missing details the owner ignored (Catalog → a Stats gap → Ignore): a home video has no venue, a
// bootleg no poster. The concert then stops counting as missing that detail, in Stats, the catalog's
// `missing=` lists and the suggestions; Stop ignoring brings it back. Band info is ignored per band
// instead (`ignoreBand` in bands.ts).

import { randomUUID } from "node:crypto"
import type { Db } from "./connection.ts"

export const IGNORABLE_DETAILS = ["artist", "date", "venue", "city", "cover", "setlist", "files"] as const
export type IgnorableDetail = (typeof IGNORABLE_DETAILS)[number]

export const isIgnorable = (field: string): field is IgnorableDetail => (IGNORABLE_DETAILS as readonly string[]).includes(field)

/** Concert id → the details ignored for it. */
export function ignoredDetails(db: Db): Map<string, Set<string>> {
  const byConcert = new Map<string, Set<string>>()
  for (const r of db.prepare("SELECT concert_id, field FROM missing_ignore").all() as { concert_id: string; field: string }[]) {
    byConcert.set(r.concert_id, (byConcert.get(r.concert_id) ?? new Set()).add(r.field))
  }
  return byConcert
}

export function setDetailIgnored(db: Db, concertId: string, field: IgnorableDetail, ignore: boolean): void {
  if (ignore) {
    db.prepare("INSERT INTO missing_ignore (id, concert_id, field, ignored_at) VALUES (?, ?, ?, ?) ON CONFLICT (concert_id, field) DO NOTHING").run(randomUUID(), concertId, field, new Date().toISOString())
  } else {
    db.prepare("DELETE FROM missing_ignore WHERE concert_id = ? AND field = ?").run(concertId, field)
  }
}
