// The songs of a concert as playlists see them (spec 011): each named chapter, or each file of a
// one-file-per-song folder, with the file it's in, where it starts and how long it is. Same order and
// rules as the TV (tvPlaylist + named chapters), so a song saved on the web plays the same on the TV.

import { songKey } from "../history/song-key.ts"
import { namedChapters, trackTitle } from "../setlist.ts"
import { tvPlaylist } from "../tv/playlist.ts"

export type ConcertSong = {
  fileId: string
  title: string
  songKey: string | null
  start: number
  seconds: number | null
}

type FileIn = { id: string; rel_path: string; bytes: number; duration_seconds: number | null; chapters: string | null }

export function concertSongs(files: FileIn[]): ConcertSong[] {
  const ordered = tvPlaylist(files)
  const songs: ConcertSong[] = []
  for (const f of ordered) {
    const chapters = (namedChapters(f) ?? []).filter((c) => c.title?.trim())
    if (chapters.length > 0) {
      chapters.forEach((c, i) => {
        const next = chapters[i + 1]?.start ?? f.duration_seconds
        const title = (c.title ?? "").trim()
        songs.push({ fileId: f.id, title, songKey: songKey(title), start: c.start, seconds: next != null ? Math.max(0, next - c.start) : null })
      })
    } else if (ordered.length > 1) {
      const title = trackTitle(f.rel_path)
      if (title) songs.push({ fileId: f.id, title, songKey: songKey(title), start: 0, seconds: f.duration_seconds })
    }
  }
  return songs
}

/**
 * Finds a saved song again (FR-002): by song key in the same file, then anywhere in the concert, then by
 * the saved start in the same file (±3 s). Null when it's gone.
 */
export function findSong(songs: ConcertSong[], saved: { fileId?: string | null; songKey?: string | null; start?: number | null }): ConcertSong | null {
  const near = (s: ConcertSong) => (saved.start == null ? 0 : Math.abs(s.start - saved.start))
  const closest = (list: ConcertSong[]) => list.sort((a, b) => near(a) - near(b))[0] ?? null
  if (saved.songKey) {
    const sameFile = songs.filter((s) => s.songKey === saved.songKey && s.fileId === saved.fileId)
    if (sameFile.length) return closest(sameFile)
    const anywhere = songs.filter((s) => s.songKey === saved.songKey)
    if (anywhere.length) return closest(anywhere)
  }
  if (saved.start != null) {
    const at = songs.filter((s) => s.fileId === saved.fileId && near(s) <= 3)
    if (at.length) return closest(at)
  }
  return null
}
