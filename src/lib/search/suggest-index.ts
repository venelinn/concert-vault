// Builds the /suggest.json index from the catalog database (the Mac app's, or the published
// copy's sanitized one).

import type { Db } from "../db/connection.ts"
import { listBands } from "../db/bands.ts"
import { publishedItems } from "../db/queries.ts"
import { concertHref, stripArtistPrefix } from "../slug.ts"
import type { ConcertQuality } from "../scan/quality.ts"
import { buildSuggestIndex, type SuggestEntry, type SuggestSound } from "./suggest.ts"

/** The sound a concert's badges lead with: Atmos, DTS:X, else 7.1 / 5.1 (stereo isn't shown, as on the badges). */
export function suggestSound(q: ConcertQuality | null): SuggestSound | null {
  if (!q) return null
  if (q.atmos) return "atmos"
  if (q.dtsx) return "dtsx"
  return q.channels === "7.1" || q.channels === "5.1" ? q.channels : null
}

export function suggestIndexFor(db: Db): SuggestEntry[] {
  return buildSuggestIndex({
    bands: listBands(db).map((b) => ({ name: b.name, slug: b.slug, concerts: b.concerts })),
    concerts: publishedItems(db).map((c) => ({
      label: stripArtistPrefix(c.title ?? c.venue, c.artist) ?? c.artist ?? "",
      artist: c.artist,
      year: c.date?.slice(0, 4) ?? null,
      href: concertHref(c),
      picture: c.quality?.resolution ?? null,
      sound: suggestSound(c.quality),
    })),
  })
}
