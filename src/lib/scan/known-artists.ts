// "Smart" artist recognition after a sync (FR-063): names that start with an artist you already
// have are that artist. "Pink Floyd Shine On Live" → Pink Floyd (show: "Shine On Live"); an
// unknown-artist concert titled "David Gilmour: Live at the Circus Maximus" → David Gilmour.
// Only scanned values change (corrections always win), and the step is re-applied every sync.

import { recomputeDerived } from "../db/concerts.ts"
import { transaction, type Db } from "../db/connection.ts"
import { stripDiscMarker } from "../parse/name.ts"
import { normalizeText } from "../search/normalize.ts"

type Known = { key: string; name: string; concerts: number; words: number }

function knownArtists(db: Db): Known[] {
  const rows = db
    .prepare(
      `SELECT c.artist_key AS key, COUNT(*) AS concerts,
              (SELECT COALESCE(x.artist_override, x.scanned_artist) FROM concert x WHERE x.artist_key = c.artist_key
               GROUP BY COALESCE(x.artist_override, x.scanned_artist) ORDER BY COUNT(*) DESC LIMIT 1) AS name,
              EXISTS (SELECT 1 FROM artist_lookup l WHERE l.artist_key = c.artist_key AND l.state = 'matched') AS identified
       FROM concert c WHERE c.artist_key IS NOT NULL AND c.content_type IS NOT 'home' GROUP BY c.artist_key`,
    )
    .all() as { key: string; concerts: number; name: string; identified: number }[]
  return rows
    .filter((r) => r.key.length >= 3 && (r.concerts >= 2 || r.identified === 1))
    .map((r) => ({ key: r.key, name: r.name, concerts: r.concerts, words: r.key.split(" ").length }))
    .sort((a, b) => b.key.length - a.key.length) // longest (most specific) name first
}

/** "Eric Clapton & Steve Winwood", "Slash ft. Myles Kennedy": a collaboration, not the solo artist. */
export function isCollaboration(rest: string | null): boolean {
  return Boolean(rest && /^(?:&|\+|\/|x|and|with|ft\.?|feat\.?|featuring|vs\.?|versus)(?:\s|$)/i.test(rest.trim()))
}

/** Words of `text` after the first `n` words, without leading punctuation ("David Gilmour: Live…"). */
function after(text: string, n: number): string | null {
  const rest = text.trim().split(/\s+/).slice(n).join(" ").replace(/^[\s:._,–—-]+/, "").trim()
  return rest || null
}

/** Re-assigns concerts (optionally of one source) to known artists. Returns how many changed. */
export function resolveKnownArtists(db: Db, sourceId?: string): number {
  const known = knownArtists(db)
  if (known.length === 0) return 0
  const counts = new Map(known.map((k) => [k.key, k.concerts]))
  const rows = db
    .prepare(
      `SELECT c.id, c.scanned_artist, c.scanned_venue, c.title, c.rel_path, c.artist_key,
              (SELECT COUNT(*) FROM concert y WHERE y.artist_key = c.artist_key) AS own
       FROM concert c WHERE c.artist_override IS NULL AND c.content_type IS NOT 'home' ${sourceId ? "AND c.source_id = ?" : ""}`,
    )
    .all(...(sourceId ? [sourceId] : [])) as {
    id: string; scanned_artist: string | null; scanned_venue: string | null; title: string | null; rel_path: string; artist_key: string | null; own: number
  }[]
  let changed = 0
  transaction(db, () => {
    for (const r of rows) {
      const folder = stripDiscMarker(r.rel_path.split("/").pop()!.replace(/\.[^.]+$/, ""))
      const texts = r.scanned_artist ? [r.scanned_artist] : [r.title, folder].filter((t): t is string => Boolean(t))
      for (const text of texts) {
        const n = normalizeText(stripDiscMarker(text))
        const hit = known.find((k) => k.key !== r.artist_key && (n === k.key || n.startsWith(`${k.key} `)))
        // Only move a concert from a smaller (or unknown) artist to a bigger, known one.
        if (!hit || (r.artist_key && (counts.get(r.artist_key) ?? r.own) >= hit.concerts)) continue
        const rest = after(stripDiscMarker(text), hit.words)
        if (isCollaboration(rest) || isCollaboration(text.trim().split(/\s+/).slice(hit.words).join(" "))) continue
        const venue = r.scanned_venue ?? rest
        db.prepare("UPDATE concert SET scanned_artist = ?, scanned_venue = ? WHERE id = ?").run(hit.name, venue, r.id)
        recomputeDerived(db, r.id)
        changed++
        break
      }
    }
  })
  return changed
}
