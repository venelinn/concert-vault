// Readable concert URLs: "/concerts/roger-waters-this-is-not-a-drill-2023-374cb2ea".
// The trailing 8 hex chars are the start of the concert's UUID, so a slug keeps resolving after
// renames (the page redirects to the current canonical slug).

import { normalizeText } from "./search/normalize.ts"

// Cyrillic to Latin (Bulgarian streamlined system, plus the Russian and Ukrainian letters), so a name
// like "Лили Иванова" gets "lili-ivanova" rather than nothing.
const CYRILLIC: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m",
  н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "ts", ч: "ch", ш: "sh",
  щ: "sht", ъ: "a", ь: "y", ю: "yu", я: "ya", ё: "yo", ы: "y", э: "e", є: "ye", і: "i", ї: "yi", ґ: "g",
}

export function slugify(text: string): string {
  return normalizeText(text.toLowerCase().replace(/[\u0400-\u04ff]/g, (ch) => CYRILLIC[ch] ?? ""))
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/, "")
}

/** "Roger Waters: This Is Not a Drill" → "This Is Not a Drill" when the artist is Roger Waters. */
export function stripArtistPrefix(title: string | null, artist: string | null): string | null {
  if (!title || !artist) return title
  const escaped = artist.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  const stripped = title.replace(new RegExp(`^${escaped}\\s*[:\\-–—]\\s*`, "i"), "").trim()
  return stripped || title
}

/** The text "Fix details & artwork" searches for: artist + show, without saying the artist twice.
 *  A show the owner corrected ("Venue / show") wins over the title read from files or TMDb. */
export function coverSearchQuery(artist: string | null, title: string | null, venue: string | null, venueCorrected: boolean): string {
  const show = (venueCorrected && venue) || stripArtistPrefix(title, artist) || venue
  if (!show) return artist ?? ""
  if (!artist || normalizeText(show).includes(normalizeText(artist))) return show
  return `${artist} ${show}`
}

export function concertSlug(c: { id: string; artist: string | null; title: string | null; venue: string | null; date: string | null }): string {
  const show = stripArtistPrefix(c.title ?? c.venue, c.artist)
  const base = slugify([c.artist, show, c.date?.slice(0, 4)].filter(Boolean).join(" "))
  return base ? `${base}-${c.id.slice(0, 8)}` : c.id.slice(0, 8)
}

export function concertHref(c: Parameters<typeof concertSlug>[0], back?: string): string {
  const href = `/concerts/${concertSlug(c)}`
  return back ? `${href}?back=${encodeURIComponent(back)}` : href
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** What to look up for a /concerts/<param>: a full UUID (old links) or the 8-char id prefix. */
export function parseConcertParam(param: string): { uuid: string } | { prefix: string } | null {
  const value = decodeURIComponent(param).toLowerCase()
  if (UUID_RE.test(value)) return { uuid: value }
  const m = /(?:^|-)([0-9a-f]{8})$/.exec(value)
  return m ? { prefix: m[1] } : null
}
