// Folder/file-name parser (research R3). Recognizes the common naming patterns:
//   "Artist - YYYY-MM-DD - Venue, City", "YYYY-MM-DD Artist - Venue", "Artist YYYY.MM.DD Venue",
// date separators - . _ /, partial dates (YYYY, YYYY-MM), and taper shorthand ("gd77-05-08") for the
// date only. Without a recognizable date the name is considered unparseable (all fields null).

import path from "node:path"
import { makeDate } from "./date.ts"

export type ParsedName = {
  artist: string | null
  date: string | null
  venue: string | null
  city: string | null
}

const EMPTY: ParsedName = { artist: null, date: null, venue: null, city: null }

const TAPER_RE = /^([a-z]{2,5})(\d{2})[-._](\d{2})[-._](\d{2})/i
const FULL_RE = /(?<!\d)(\d{4})[-._/](\d{2})[-._/](\d{2})(?!\d)/
/** Day-first (or month-first) full dates: "19.12.2021", "12-19-2021". */
const DMY_RE = /(?<!\d)(\d{1,2})[-._/](\d{1,2})[-._/](\d{4})(?!\d)/
const MONTH_RE = /(?<!\d)(\d{4})[-._/](\d{2})(?![-._/]?\d)/
const YEAR_RE = /(?<![\d])(19[4-9]\d|20[0-4]\d)(?!\d)/

/** Release-group / encoding tags: everything from the first such token on is dropped. */
const SCENE_TAIL_RE =
  /[\s.\-_[(]+(?:\d{3,4}p|hdtv\w*|blu-?ray|bdrip|brrip|web-?dl|webrip|x26[45]|h\.?26[45]|hevc|remux|uhd|dvdrip|ac3|dts(?:-hd)?)\b.*$/i

const EDGE_JUNK = /^[\s\-–—_,.:;|~()[\]{}]+|[\s\-–—_,.:;|~([{]+$/g

function balanceBrackets(value: string): string {
  let v = value
  for (const [open, close] of [["(", ")"], ["[", "]"]] as const) {
    const opens = v.split(open).length - 1
    const closes = v.split(close).length - 1
    if (closes > opens) v = v.replace(close, "")
    else if (opens > closes) v = `${v}${close.repeat(opens - closes)}`
  }
  return v
}

function clean(value: string): string | null {
  const v = value
    .replace(/_/g, " ")
    .replace(/\(\s*\)|\[\s*\]/g, "")
    .replace(/\s+/g, " ")
    .replace(EDGE_JUNK, "")
    .trim()
  const balanced = v ? balanceBrackets(v).replace(EDGE_JUNK, "").trim() : ""
  // A lone number left over (e.g. the "1972)" of "(1965-1972)") is not a name.
  if (!balanced || /^\d{1,4}$/.test(balanced)) return null
  return balanced
}

/** "Lili.Ivanova.Arena.2022" → "Lili Ivanova Arena 2022" (scene-style names have no spaces). */
function despaceDots(name: string): string {
  if (/\s/.test(name) || !name.includes(".")) return name
  // Keep dots between digits (dates like 2021.12.19); turn the rest into spaces.
  return name.replace(/(?<=\D)\.|\.(?=\D)/g, " ")
}

type DateMatch = { date: string; index: number; length: number }

function findDate(name: string): DateMatch | null {
  const full = FULL_RE.exec(name)
  if (full) {
    const date = makeDate(Number(full[1]), Number(full[2]), Number(full[3]))
    if (date) return { date, index: full.index, length: full[0].length }
  }
  const dmy = DMY_RE.exec(name)
  if (dmy) {
    const a = Number(dmy[1])
    const b = Number(dmy[2])
    // Day-first unless the first number can't be a day-of-month pairing (US month-first when b > 12).
    const [day, month] = b > 12 ? [b, a] : [a, b]
    const date = makeDate(Number(dmy[3]), month, day)
    if (date) return { date, index: dmy.index, length: dmy[0].length }
  }
  const month = MONTH_RE.exec(name)
  if (month) {
    const date = makeDate(Number(month[1]), Number(month[2]))
    if (date) return { date, index: month.index, length: month[0].length }
  }
  const year = YEAR_RE.exec(name)
  if (year) {
    const date = makeDate(Number(year[1]))
    if (date) return { date, index: year.index, length: year[0].length }
  }
  return null
}

function splitVenueCity(value: string | null): { venue: string | null; city: string | null } {
  if (!value) return { venue: null, city: null }
  const comma = value.lastIndexOf(",")
  if (comma === -1) return { venue: clean(value), city: null }
  return { venue: clean(value.slice(0, comma)), city: clean(value.slice(comma + 1)) }
}

/** Parses a folder name, or a file name (its extension is ignored). */
export function parseName(rawName: string, isFile = false): ParsedName {
  const name = (isFile ? path.parse(rawName).name : rawName).trim()
  if (!name) return EMPTY

  const taper = TAPER_RE.exec(name)
  if (taper) {
    const yy = Number(taper[2])
    const year = yy >= 40 ? 1900 + yy : 2000 + yy
    const date = makeDate(year, Number(taper[3]), Number(taper[4]))
    if (date) return { ...EMPTY, date }
  }

  const tidy = despaceDots(name).replace(SCENE_TAIL_RE, "")
  const found = findDate(tidy)
  if (!found) {
    // No date, but "Artist - Title" is still informative (e.g. "Roger Waters - In the Flesh").
    const dash = tidy.search(/\s[-–—]\s/)
    if (dash === -1) return EMPTY
    return { artist: clean(tidy.slice(0, dash)), date: null, venue: clean(tidy.slice(dash + 3)), city: null }
  }

  const before = clean(tidy.slice(0, found.index))
  // A bracketed release year after the concert date ("… 2019 [2022]") is not a venue.
  const after = clean(tidy.slice(found.index + found.length).replace(/[[(]\s*\d{4}\s*[\])]/g, ""))

  if (before) {
    // "Artist - Title [2024]": the first dash separates the artist from the show title.
    const dash = before.search(/\s[-–—]\s/)
    if (dash !== -1) {
      const artist = clean(before.slice(0, dash))
      const title = clean(before.slice(dash + 3))
      if (after) return { artist, date: found.date, ...splitVenueCity(after) }
      return { artist, date: found.date, venue: title, city: null }
    }
    return { artist: before, date: found.date, ...splitVenueCity(after) }
  }

  // Date first: "YYYY-MM-DD Artist - Venue, City"
  if (after) {
    const dash = after.search(/\s[-–—]\s/)
    if (dash !== -1) {
      return { artist: clean(after.slice(0, dash)), date: found.date, ...splitVenueCity(after.slice(dash + 3)) }
    }
    return { artist: after, date: found.date, venue: null, city: null }
  }

  return { ...EMPTY, date: found.date }
}

/** Date found in a file name, used by FR-002 rule 2 (different dates → one concert per file). */
export function dateInFileName(fileName: string): string | null {
  return parseName(fileName, true).date
}

/** Removes a trailing disc marker ("BD2", "CD 1", "Disc 2", "DVD1", "Blu-ray 2", "(Disc 1)"). */
export function stripDiscMarker(value: string): string {
  return value.replace(/[\s._-]*[([]?\b(?:bd|cd|dvd|disc|disk|blu-?ray)[\s._-]*\d{1,2}[)\]]?\s*$/i, "").trim()
}

/** The number of a trailing disc marker, or null. */
export function discNumber(value: string): number | null {
  const m = /\b(?:bd|cd|dvd|disc|disk|blu-?ray)[\s._-]*(\d{1,2})[)\]]?\s*$/i.exec(value)
  return m ? Number(m[1]) : null
}
