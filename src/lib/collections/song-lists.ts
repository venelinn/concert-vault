// Song lists (spec 012 phase 2): smart playlists saved from a song search. "Every Comfortably Numb" holds
// every performance of a song (by song key, spec 007); "Songs with Richie Sambora" every song whose
// title credits that guest ("feat. Richie Sambora", "(with Richie Sambora)"). Pure; the TV has the same
// rules in SongLists.kt.

import type { ConcertSong } from "../playlists/songs.ts"
import { tidy } from "./definitions.ts"

export type SongListKind = "song" | "guest"

export type SongListRecord = {
  id: string
  kind: SongListKind
  /** Song key, or the guest's tidied name. */
  value: string
  name: string
  createdAt?: string | null
  updatedAt: string
  deletedAt?: string | null
}

export const NAME_MAX = 80
const VALUE_MAX = 100

const CREDIT_IN_BRACKETS = /[([]\s*(?:feat\.?|ft\.?|featuring|with)\s+([^)\]]+)[)\]]/giu
const CREDIT_AT_END = /\s(?:feat\.|ft\.|featuring)\s+([^()[\]]+)$/iu

/** Guests credited in a song title: "Livin' on a Prayer (feat. Richie Sambora)" → ["Richie Sambora"]. */
export function guestsOf(title: string | null | undefined): string[] {
  const t = (title ?? "").trim()
  const parts: string[] = []
  for (const m of t.matchAll(CREDIT_IN_BRACKETS)) parts.push(m[1])
  const end = CREDIT_AT_END.exec(t)
  if (end) parts.push(end[1])
  return parts
    .flatMap((p) => p.split(/\s*(?:,|&|\band\b|\+)\s*/u))
    .map((n) => n.trim())
    // A name starts with a capital ("vocal intro" is a note, not a guest).
    .filter((n) => n.length > 1 && /^\p{Lu}/u.test(n))
}

/** A song's name without its guest credits: "Bed of Roses (feat. Richie Sambora)" → "Bed of Roses". */
export function songName(title: string): string {
  return title.replace(CREDIT_IN_BRACKETS, "").replace(CREDIT_AT_END, "").replace(/\s+/g, " ").trim() || title.trim()
}

/** The stable id both the Mac and a TV give a song list, so the same list is never made twice. */
export function songListId(kind: SongListKind, value: string): string {
  return `${kind}-${tidy(value).replace(/ /g, "-")}`.slice(0, 120)
}

export function parseSongListRecord(value: unknown): SongListRecord | null {
  if (!value || typeof value !== "object") return null
  const v = value as Record<string, unknown>
  const str = (x: unknown) => (typeof x === "string" ? x : null)
  const kind = v.kind === "song" || v.kind === "guest" ? v.kind : null
  const val = str(v.value)?.trim()
  const name = str(v.name)?.trim().replace(/\s+/g, " ")
  const updatedAt = str(v.updatedAt)
  const id = str(v.id)
  if (!kind || !val || val.length > VALUE_MAX || !name || name.length > NAME_MAX || !updatedAt || !id) return null
  if (id !== songListId(kind, val)) return null
  return { id, kind, value: kind === "guest" ? tidy(val) : val, name, createdAt: str(v.createdAt), updatedAt, deletedAt: str(v.deletedAt) }
}

export type SongListConcert = { id: string; date: string | null; artist: string | null; songs: ConcertSong[] }

export type SongListItem = { concertId: string; fileId: string; songKey: string | null; title: string; start: number; seconds: number | null }

/** What a song list holds now, oldest show first. */
export function songListItems(kind: SongListKind, value: string, concerts: SongListConcert[]): SongListItem[] {
  const matches = (s: ConcertSong) => (kind === "song" ? s.songKey === value : guestsOf(s.title).some((g) => tidy(g) === value))
  return [...concerts]
    .sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999") || (a.artist ?? "").localeCompare(b.artist ?? ""))
    .flatMap((c) => c.songs.filter(matches).map((s) => ({ concertId: c.id, fileId: s.fileId, songKey: s.songKey, title: s.title, start: s.start, seconds: s.seconds })))
}
