import { stripArtistPrefix } from "@/lib/slug"

/** "Band — Show (1997)" for a pick; missing parts are left out. */
export function pickTitle(c: { artist: string | null; title: string | null; venue: string | null; date: string | null }, unknownArtist: string): string {
  const show = stripArtistPrefix(c.title, c.artist) ?? c.venue
  const year = c.date?.slice(0, 4)
  return `${[c.artist ?? unknownArtist, show].filter(Boolean).join(" — ")}${year ? ` (${year})` : ""}`
}
