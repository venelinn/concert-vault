// Kodi/Jellyfin `.nfo` sidecar reader (FR-055, research R17). Tolerant and dependency-free:
// only XML documents with a <movie> or <musicvideo> root are used; scene-release NFOs (ASCII art,
// release notes) are ignored.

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
  const root = /<(movie|musicvideo)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/i.exec(text)
  if (!root) return null
  const xml = root[2]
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
