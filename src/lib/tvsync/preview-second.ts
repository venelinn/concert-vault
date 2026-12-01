// Which song previews the TV asks for (spec 003 T019): the same songs and seconds as the TV's
// `songsOf` / `previewSecond` (tv/…/data/Setlist.kt), so the snapshot ships exactly those frames.

export type PreviewFile = {
  id: string
  durationSeconds: number | null
  videoCodec: string | null
  title: string | null
  chapters: { start: number; title: string }[]
}

type Song = { fileIndex: number; startSeconds: number }

/** The concert's songs in playing order (TV `songsOf`). */
export function songsOf(playlist: PreviewFile[]): Song[] {
  const out: Song[] = []
  playlist.forEach((file, index) => {
    if (file.chapters.length > 0) for (const c of file.chapters) out.push({ fileIndex: index, startSeconds: c.start })
    else if (file.title !== null) out.push({ fileIndex: index, startSeconds: 0 })
  })
  return out
}

/** A little into the song (≤ 15 s, a third of it at most), never past its end (TV `previewSecond`). */
export function previewSecond(songs: Song[], song: Song, files: PreviewFile[]): number {
  const next = songs.find((s) => s.fileIndex === song.fileIndex && s.startSeconds > song.startSeconds)
  const end = next?.startSeconds ?? files[song.fileIndex]?.durationSeconds ?? song.startSeconds + 60
  const into = Math.min(Math.max((end - song.startSeconds) / 3, 0), 15)
  return Math.max(Math.trunc(song.startSeconds + into), 0)
}

/** Every (file, second) preview the TV's setlist shows; audio-only files have none. */
export function previewsFor(playlist: PreviewFile[]): { fileId: string; second: number }[] {
  const songs = songsOf(playlist)
  const seen = new Set<string>()
  const out: { fileId: string; second: number }[] = []
  for (const song of songs) {
    const file = playlist[song.fileIndex]
    if (!file?.videoCodec) continue
    const second = previewSecond(songs, song, playlist)
    const key = `${file.id}-${second}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ fileId: file.id, second })
  }
  return out
}
