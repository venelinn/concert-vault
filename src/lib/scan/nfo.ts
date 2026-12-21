// Kodi/Jellyfin `.nfo` sidecar reader (FR-055, research R17). Tolerant and dependency-free:
// only XML documents with a <movie>, <musicvideo> or (a TV show's episode, spec 013) <episodedetails>
// root are used; scene-release NFOs (ASCII art, release notes) are ignored. A show's own tvshow.nfo is
// read by parseShowNfo.

import { stripSetlist } from "../setlist.ts"
import { makeDate } from "../parse/date.ts"

export type NfoInfo = {
  title: string | null
  artist: string | null
  date: string | null
  plot: string | null
  genre: string | null
  tmdbId: string | null
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }

function decode(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) => {
      if (e[0] === "#") return String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1)))
      return ENTITIES[e] ?? m
    })
    .trim()
}

function field(xml: string, tag: string): string | null {
  const m = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i").exec(xml)
  const v = m ? decode(m[1]) : ""
  return v.length > 0 ? v : null
}

function dateFrom(premiered: string | null, year: string | null): string | null {
  const m = premiered ? /^(\d{4})-(\d{2})-(\d{2})/.exec(premiered) : null
  if (m) return makeDate(Number(m[1]), Number(m[2]), Number(m[3]))
  const y = year ? /^(\d{4})/.exec(year) : null
  return y ? makeDate(Number(y[1])) : null
}

export function parseNfo(text: string): NfoInfo | null {
  const root = /<(movie|musicvideo|episodedetails)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/i.exec(text)
  if (!root) return null
  const xml = root[2]
  // An episode's NFO gives its plot and date only: its title is just the episode's name ("Metallica"),
  // which would lose the show in front, and its TMDb id is an episode's, not a film's.
  if (root[1].toLowerCase() === "episodedetails") {
    return { title: null, artist: null, date: dateFrom(field(xml, "aired") ?? field(xml, "premiered"), field(xml, "year")), plot: field(xml, "plot") ?? field(xml, "outline"), genre: null, tmdbId: null }
  }
  const tmdb = /<uniqueid[^>]*type=["']tmdb["'][^>]*>\s*(\d+)\s*<\/uniqueid>/i.exec(xml)?.[1] ?? field(xml, "tmdbid")
  return {
    title: field(xml, "title"),
    artist: field(xml, "artist"),
    date: dateFrom(field(xml, "premiered") ?? field(xml, "aired"), field(xml, "year")),
    plot: stripSetlist(field(xml, "plot") ?? field(xml, "outline")),
    genre: field(xml, "genre"),
    tmdbId: tmdb,
  }
}

/** A show's tvshow.nfo (Kodi/Jellyfin): what the show is about. Null for an empty marker file. */
export function parseShowNfo(text: string): { plot: string | null } | null {
  const root = /<tvshow(?:\s[^>]*)?>([\s\S]*?)<\/tvshow>/i.exec(text)
  if (!root) return null
  return { plot: field(root[1], "plot") ?? field(root[1], "outline") }
}
