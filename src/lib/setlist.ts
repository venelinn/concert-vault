// Setlist for the concert page: named chapters inside MKV/MP4 files (song titles with start
// times), or, for one-file-per-song folders, the files themselves. Pure; unit-tested.

export type Chapter = { start: number; end: number | null; title: string | null }
export type SetlistEntry = { title: string; start: number | null; duration: number | null }
export type SetlistPart = { label: string | null; entries: SetlistEntry[] }
export type Setlist = { source: "chapters" | "files"; parts: SetlistPart[] }

type FileIn = { rel_path: string; duration_seconds: number | null; chapters: string | Chapter[] | null }

const GENERIC = /^(?:chapter|chapitre|kapitel|capitulo|capítulo|scene|track)?\s*#?\s*\d{1,3}$/i

/** "01. Love Will Set You Free .mkv" → "Love Will Set You Free". */
export function trackTitle(fileName: string): string {
  const base = fileName.split("/").pop() ?? fileName
  return base
    .replace(/\.[a-z0-9]{2,4}$/i, "")
    .replace(/_/g, " ")
    .replace(TRACK_PREFIX, "")
    .replace(/\.{2,}/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

/** "07 - ", "01. ", "d1t03. ", "05) ", or "01 " (two digits with a leading zero). */
const TRACK_PREFIX = /^\s*(?:d\d{1,2}\s*)?t?(?:\d{1,3}\s*[.)\-–—]+|0\d\s)\s*/i

function parseChapters(value: FileIn["chapters"]): Chapter[] {
  if (!value) return []
  if (Array.isArray(value)) return value
  try {
    const parsed = JSON.parse(value) as unknown
    return Array.isArray(parsed) ? (parsed as Chapter[]) : []
  } catch {
    return []
  }
}

function named(chapters: Chapter[]): boolean {
  const titled = chapters.filter((c) => c.title && !GENERIC.test(c.title.trim()))
  return chapters.length >= 3 && titled.length >= Math.ceil(chapters.length * 0.6)
}

/** A file's chapters when they are real song titles (not "Chapter 01" or unnamed), else null. */
export function namedChapters(file: Pick<FileIn, "chapters">): Chapter[] | null {
  const chapters = parseChapters(file.chapters)
  return named(chapters) ? chapters : null
}

/** OGM chapter file ("CHAPTER01=00:00:00.000" / "CHAPTER01NAME=…"), read by mkvmerge, mpv and others. */
export function ogmChapters(chapters: Chapter[]): string {
  const stamp = (t: number) => {
    const ms = Math.max(0, Math.round(t * 1000))
    const h = Math.floor(ms / 3_600_000)
    const m = Math.floor((ms % 3_600_000) / 60_000)
    const sec = Math.floor((ms % 60_000) / 1000)
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}.${String(ms % 1000).padStart(3, "0")}`
  }
  return chapters
    .map((c, i) => {
      const n = String(i + 1).padStart(2, "0")
      return `CHAPTER${n}=${stamp(c.start)}\nCHAPTER${n}NAME=${(c.title ?? `Chapter ${i + 1}`).replace(/[\r\n]+/g, " ")}`
    })
    .join("\n")
    .concat("\n")
}

/** Plain-text setlist appended to the NFO plot (Kodi/Jellyfin show it); stripped again on read. */
export const NFO_SETLIST_HEADING = "Setlist:"

export function setlistText(setlist: Setlist): string {
  const lines: string[] = [NFO_SETLIST_HEADING]
  for (const part of setlist.parts) {
    if (part.label) lines.push(part.label)
    part.entries.forEach((e, i) => lines.push(`${i + 1}. ${e.title}${e.start !== null ? ` (${formatClock(e.start)})` : ""}`))
  }
  return lines.join("\n")
}

/** Removes a setlist block this app appended to an NFO plot. */
export function stripSetlist(plot: string | null): string | null {
  if (!plot) return plot
  const i = plot.indexOf(`\n\n${NFO_SETLIST_HEADING}\n`)
  const out = (i >= 0 ? plot.slice(0, i) : plot.startsWith(`${NFO_SETLIST_HEADING}\n`) ? "" : plot).trim()
  return out || null
}

export function buildSetlist(files: FileIn[]): Setlist | null {
  const sorted = [...files].sort((a, b) => a.rel_path.localeCompare(b.rel_path, undefined, { numeric: true }))
  const withChapters = sorted.map((f) => ({ f, chapters: parseChapters(f.chapters) })).filter((x) => named(x.chapters))
  if (withChapters.length > 0) {
    return {
      source: "chapters",
      parts: withChapters.map(({ f, chapters }) => ({
        label: withChapters.length > 1 ? trackTitle(f.rel_path) : null,
        entries: chapters.map((c, i) => ({
          title: c.title && !GENERIC.test(c.title.trim()) ? c.title.trim() : `#${i + 1}`,
          start: c.start,
          duration: c.end !== null ? Math.max(0, c.end - c.start) : null,
        })),
      })),
    }
  }
  // One file per song: at least 3 files whose names look like tracks ("01. …").
  const numbered = sorted.filter((f) => TRACK_PREFIX.test((f.rel_path.split("/").pop() ?? "").replace(/_/g, " ")))
  if (numbered.length >= 3 && numbered.length >= sorted.length * 0.6) {
    return { source: "files", parts: [{ label: null, entries: numbered.map((f) => ({ title: trackTitle(f.rel_path), start: null, duration: f.duration_seconds })) }] }
  }
  return null
}

/** 3723 → "1:02:03", 185 → "3:05". */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = String(s % 60).padStart(2, "0")
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`
}
