// Combine artists (FR-063), like merging faces in Google Photos: every concert of one band moves
// to another (an artist correction, so it survives syncs), plus suggestions for likely pairs.

import { randomUUID } from "node:crypto"
import { removeCached } from "../artwork/process.ts"
import { setOverrides } from "../db/concerts.ts"
import { listBands, type BandSummary as Band } from "../db/bands.ts"
import { nowIso, transaction, type Db } from "../db/connection.ts"
import { isCollaboration } from "../scan/known-artists.ts"
import { renameArtist } from "./local.ts"

/** The name a band is shown under: the most common effective artist among its concerts. */
export function bandDisplayName(db: Db, key: string): string | null {
  const row = db
    .prepare(
      `SELECT COALESCE(artist_override, scanned_artist) AS name, COUNT(*) AS n FROM concert
       WHERE artist_key = ? GROUP BY name ORDER BY n DESC, name LIMIT 1`,
    )
    .get(key) as { name: string } | undefined
  return row?.name ?? null
}

/** Moves every concert of `fromKey` to the band `toKey`. Returns how many concerts moved. */
export async function mergeArtists(db: Db, fromKey: string, toKey: string): Promise<number> {
  if (fromKey === toKey) return 0
  const target = bandDisplayName(db, toKey)
  if (!target) return 0
  const moved = renameArtist(db, fromKey, target)
  // The old band is now empty: drop its online info and images (the target keeps its own).
  const leftover = (db.prepare("SELECT COUNT(*) AS n FROM concert WHERE artist_key = ?").get(fromKey) as { n: number }).n
  if (leftover === 0) {
    const art = db.prepare("SELECT id, cache_key FROM artwork WHERE artist_key = ?").all(fromKey) as { id: string; cache_key: string }[]
    transaction(db, () => {
      for (const a of art) db.prepare("DELETE FROM artwork WHERE id = ?").run(a.id)
      db.prepare("DELETE FROM artist_lookup WHERE artist_key = ?").run(fromKey)
      db.prepare("DELETE FROM artist_merge_dismissal WHERE from_key = ? OR to_key = ?").run(fromKey, fromKey)
    })
    for (const a of art) await removeCached(a.cache_key)
  }
  return moved
}

/** Assigns a band to a concert with an unknown (or wrong) artist. */
export function setConcertBand(db: Db, concertId: string, toKey: string): boolean {
  const target = bandDisplayName(db, toKey)
  if (!target) return false
  setOverrides(db, concertId, { artist: target })
  return true
}

export type MergeSuggestion = { from: Band; to: Band; reason: "prefix" | "spelling" }

/** "the beatles" ~ "beatles", "simon & garfunkel" ~ "simon and garfunkel". */
function loose(key: string): string {
  return key.replace(/^the /, "").replace(/ & /g, " and ").replace(/\s+/g, " ").trim()
}

/**
 * Likely duplicate artists: a band whose name starts with another band's full name
 * ("Pink Floyd Shine On Live" → "Pink Floyd"), or the same name up to "The" / "&".
 * The smaller band is suggested into the bigger one. Dismissed pairs are left out.
 */
export function mergeSuggestions(db: Db): MergeSuggestion[] {
  const bands = listBands(db, "concerts")
  const dismissed = new Set((db.prepare("SELECT from_key, to_key FROM artist_merge_dismissal").all() as { from_key: string; to_key: string }[]).map((d) => `${d.from_key}\n${d.to_key}`))
  const out: MergeSuggestion[] = []
  const seen = new Set<string>()
  for (const a of bands) {
    for (const b of bands) {
      if (a.artistKey === b.artistKey) continue
      let reason: MergeSuggestion["reason"] | null = null
      const rest = a.name.trim().split(/\s+/).slice(b.artistKey.split(" ").length).join(" ")
      if (a.artistKey.startsWith(`${b.artistKey} `) && b.artistKey.length >= 3 && !isCollaboration(rest)) reason = "prefix"
      else if (loose(a.artistKey) === loose(b.artistKey) && (a.concerts < b.concerts || (a.concerts === b.concerts && a.artistKey > b.artistKey))) reason = "spelling"
      if (!reason) continue
      const pair = `${a.artistKey}\n${b.artistKey}`
      if (dismissed.has(pair) || seen.has(a.artistKey)) continue
      seen.add(a.artistKey)
      out.push({ from: a, to: b, reason })
    }
  }
  return out
}

export function dismissMergeSuggestion(db: Db, fromKey: string, toKey: string): void {
  db.prepare("INSERT OR IGNORE INTO artist_merge_dismissal (id, from_key, to_key, dismissed_at) VALUES (?, ?, ?, ?)").run(randomUUID(), fromKey, toKey, nowIso())
}
