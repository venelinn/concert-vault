// Song key (spec 007 contracts/song-key.md): one normalised name per song, so performances of the same
// song in different concerts group together for search, top songs and versions. The TV has the same
// rules in SongKey.kt; both pass tests/fixtures/song-keys.json.
import { GENERIC } from "../setlist.ts"

/** Words a trailing "(…)" / "[…]" / " - …" part may consist of and still be dropped. */
const SUFFIX_WORDS = new Set([
  "live", "intro", "outro", "acoustic", "unplugged", "edit", "version", "remix", "instrumental",
  "extended", "short", "radio", "album", "single",
])

/** Chapter names that are parts of a show, not songs. */
const NOT_SONGS = new Set([
  "intro", "outro", "encore", "interlude", "credits", "end credits", "opening", "applause", "break",
  "interview", "soundcheck", "tuning", "crowd",
])

const TRAILING_BRACKET = /\s*[([]([^()[\]]*)[)\]]\s*$/u
const TRAILING_DASH = /\s+[-–—]\s+([^-–—]+)$/u

function onlySuffixWords(part: string): boolean {
  const words = part.split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  return words.length > 0 && words.every((w) => SUFFIX_WORDS.has(w) || /^\d+$/.test(w))
}

/** "Summer Of '69 (Live)" → "summer of 69"; null when the name is not a song ("Intro", "Chapter 03"). */
export function songKey(title: string | null | undefined): string | null {
  const raw = (title ?? "").trim()
  if (!raw || GENERIC.test(raw)) return null
  let s = raw.normalize("NFKD").replace(/\p{M}+/gu, "").toLowerCase().replace(/&/g, " and ")
  for (;;) {
    const m = TRAILING_BRACKET.exec(s) ?? TRAILING_DASH.exec(s)
    if (!m || !onlySuffixWords(m[1]) || m.index === 0) break
    s = s.slice(0, m.index)
  }
  s = s
    .replace(/['’"“”`]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
  if (!s || NOT_SONGS.has(s)) return null
  return s
}

export const isSong = (title: string | null | undefined): boolean => songKey(title) !== null
