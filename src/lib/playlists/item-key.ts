// Pure helpers shared by the server and the browser (spec 011).

/** What a playlist entry points at: a whole concert (no song fields) or one song in it. */
export type PlaylistItemInput = {
  concertId: string
  fileId?: string | null
  songKey?: string | null
  title?: string | null
  start?: number | null
  seconds?: number | null
}

export const isSongItem = (i: PlaylistItemInput) => Boolean(i.songKey || i.title || i.start != null)

/** Two entries are the same when they're the same concert, or the same song in the same file (FR-003). */
export function itemKey(i: PlaylistItemInput): string {
  if (!isSongItem(i)) return `c:${i.concertId}`
  const where = i.songKey ?? (i.start != null ? Math.round(i.start).toString() : i.title ?? "")
  return `s:${i.concertId}:${i.fileId ?? ""}:${where}`
}
