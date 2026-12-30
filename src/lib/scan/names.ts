// How a recognized concert is named from its folder and file names (FR-004). Pure: no disk, no db.
// Shared with the TV's Kotlin port through tests/fixtures/scan-golden (spec 005 research S2).

import { trackTitle } from "../setlist.ts"
import { parseName, type ParsedName, stripDiscMarker } from "../parse/name.ts"
import { normalizeText } from "../search/normalize.ts"
import { artistKey } from "../duplicates/keys.ts"
import { VARIOUS_ARTISTS } from "../various.ts"
import type { Candidate } from "./recognize.ts"

/**
 * Details parsed from names, most specific first, each step only filling what is still unknown:
 * the concert's own name → its single media file (an "Artist/" folder holding one loose show) →
 * enclosing folders, nearest first ("Show [2016]/EXTRAS") → for folders with several files, the
 * folder's own name as the artist ("Tina Turner/").
 */
/**
 * An episode's band (spec 013): the "<Artist> - <Title>" part, or its subject when that's an artist the
 * library knows ("Metallica"), else Various Artists so it never counts as a missing band.
 */
function episodeName(candidate: Candidate, known: ReadonlySet<string>): ParsedName {
  const e = candidate.episode!
  const subjectKey = e.subject ? artistKey(e.subject) : null
  const artist = e.artist ?? (subjectKey && known.has(subjectKey) ? e.subject : VARIOUS_ARTISTS)
  return { artist, date: null, venue: null, city: null }
}


/**
 * Finder shows a "/" typed in a file or folder name ("AC/DC") as ":" at the file-system level, so the
 * names the scan reads say "AC:DC". A ":" can't be typed in Finder, so every one is a "/".
 */
const finderName = (text: string | null) => (text === null ? null : text.replace(/:/g, "/"))

export function nameFor(candidate: Candidate, known: ReadonlySet<string> = new Set(), home = false): ParsedName {
  const result = namesFrom(candidate, known)
  // Spec 018: a home video nothing could be read from ("8 Happy Years.m4v", "sesia.m2ts") is named after
  // its file, so it has a name to click and fix.
  if (home && !result.artist && !result.venue) result.artist = trackTitle(candidate.name) || null
  return { ...result, artist: finderName(result.artist), venue: finderName(result.venue), city: finderName(result.city) }
}

function namesFrom(candidate: Candidate, known: ReadonlySet<string>): ParsedName {
  if (candidate.episode) return episodeName(candidate, known)
  const result: ParsedName = { ...parseName(candidate.name, candidate.kind === "file") }
  const fill = (p: ParsedName) => {
    result.artist ??= p.artist
    result.date ??= p.date
    result.venue ??= p.venue
    result.city ??= p.city
  }
  if (candidate.kind === "folder" && candidate.mediaFiles.length === 1) {
    fill(parseName(candidate.mediaFiles[0].name, true))
  }
  const ancestors = candidate.relPath.split("/").slice(0, -1).reverse()
  // "David Gilmour/David Gilmour Live at the Circus Maximus BD2": a name that starts with its parent
  // folder's name belongs to that artist; the rest is the show (disc markers dropped).
  const parent = ancestors[0]
  if (parent && !/\s[-–—]\s/.test(parent)) {
    const own = stripDiscMarker(candidate.kind === "file" ? candidate.name.replace(/\.[^.]+$/, "") : candidate.name)
    const p = normalizeText(parent)
    const n = normalizeText(own)
    if (p.length >= 3 && n.startsWith(`${p} `) && (!result.artist || normalizeText(result.artist).startsWith(p))) {
      const rest = own.slice(parent.trim().length).replace(/^[\s:._-]+/, "").trim()
      result.artist = parent.trim()
      if (rest && (!result.venue || normalizeText(result.venue).startsWith(p))) result.venue = rest
    }
  }
  // A loose file inside an "Artist - Collection" folder (e.g. "Pink Floyd - The Early Years/
  // 3_DRAMATIS.ATION_1969.mkv") belongs to that artist; the file's own "artist" is really a title.
  if (candidate.kind === "file" && result.artist) {
    const owner = ancestors.filter((a) => /\s[-–—]\s/.test(a)).map((a) => parseName(a)).find((p) => p.artist)
    if (owner?.artist && !normalizeText(result.artist).includes(normalizeText(owner.artist))) {
      result.venue = result.venue ?? result.artist
      result.artist = owner.artist
    }
  }
  for (const folder of ancestors) {
    if (result.artist && result.date) break
    fill(parseName(folder))
  }
  // Only folders holding several files are treated as an artist folder ("Tina Turner/"); a lone
  // undated folder like "untitled bootleg" stays Unknown.
  if (!result.artist && candidate.kind === "folder" && candidate.mediaFiles.length >= 2) result.artist = candidate.name.trim() || null
  return result
}
