// Builds the /suggest.json index from the catalog database (the Mac app's, or the published
// copy's sanitized one).

import type { Db } from "../db/connection.ts"
import { listBands } from "../db/bands.ts"
import { publishedItems } from "../db/queries.ts"
import { concertHref, stripArtistPrefix } from "../slug.ts"
import { buildSuggestIndex, type SuggestEntry } from "./suggest.ts"

export function suggestIndexFor(db: Db): SuggestEntry[] {
  return buildSuggestIndex({
    bands: listBands(db).map((b) => ({ name: b.name, slug: b.slug, concerts: b.concerts })),
    concerts: publishedItems(db).map((c) => ({
      label: stripArtistPrefix(c.title ?? c.venue, c.artist) ?? c.artist ?? "",
      artist: c.artist,
      year: c.date?.slice(0, 4) ?? null,
      href: concertHref(c),
    })),
  })
}
