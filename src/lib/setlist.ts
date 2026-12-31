// Setlist for the concert page: named chapters inside MKV/MP4 files (song titles with start
// times), or, for one-file-per-song folders, the files themselves. Pure; unit-tested.

export type Chapter = { start: number; end: number | null; title: string | null }
export type SetlistEntry = { title: string; start: number | null; duration: number | null }
export type SetlistPart = { label: string | null; entries: SetlistEntry[] }
export type Setlist = { source: "chapters" | "files"; parts: SetlistPart[] }

type FileIn = { rel_path: string; duration_seconds: number | null; chapters: string | Chapter[] | null }

// "Chapter 01", "Епизод 02", "12", and chapters named after their own start time ("00:03:59.439").
export const GENERIC = /^(?:(?:chapter|chapitre|kapitel|capitulo|capítulo|capitolo|scene|track|episode|épisode|episodio|епизод|глава|part)?\s*#?\s*\d{1,3}|\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d+)?)$/i

/**
 * Whether every chapter of a file has a real name (at least two chapters). The Concert Chapters app
 * uses the same test to open such a video's chapters as they are, without drafting anything.
 */
export function everyChapterNamed(file: Pick<FileIn, "chapters">): boolean {
  const chapters = parseChapters(file.chapters)
  return chapters.length >= 2 && chapters.every((c) => !!c.title?.trim() && !GENERIC.test(c.title.trim()))
}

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
/**
 * Every chapter of a documentary or film (spec 014), named or not: placeholder names ("Chapter 01",
 * "00:10:53") come back empty so the TV can number them. Null below two chapters.
 */
export function allChapters(file: Pick<FileIn, "chapters">): Chapter[] | null {
  const chapters = parseChapters(file.chapters)
  if (chapters.length < 2) return null
  return chapters.map((c) => {
    const title = c.title?.trim() ?? ""
    return { ...c, title: GENERIC.test(title) ? "" : title }
  })
}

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

export type ChapterFile = { label: string | null; fileName: string; text: string }

/**
 * The setlist as downloadable chapter files (published copy): one OGM file ("CHAPTER01=…") per video that
 * has named chapters, named after the concert ("Sting - l'Olympia de Paris (2017).chapters.txt") with the
 * part ("CD1") when there are several. The file names never come from the owner's folders.
 */
export function chapterFiles(files: FileIn[], baseName: string): ChapterFile[] {
  const sorted = [...files].sort((a, b) => a.rel_path.localeCompare(b.rel_path, undefined, { numeric: true }))
  const real = sorted.filter((f) => f.duration_seconds === null || f.duration_seconds >= MIN_SONG_SECONDS)
  const withChapters = real.map((f) => ({ f, chapters: parseChapters(f.chapters) })).filter(({ chapters }) => named(chapters))
  const base = baseName.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() || "Concert"
  const several = withChapters.length > 1
  return withChapters.map(({ f, chapters }, i) => {
    const label = several ? (partLabel(f.rel_path) ?? `Part ${i + 1}`) : null
    const name = label ? `${base} - ${label.replace(/[\\/:*?"<>|]+/g, " ").trim()}` : base
    return { label, fileName: `${name}.chapters.txt`, text: ogmChapters(chapters) }
  })
}

/** Reads an OGM chapter file back (the inverse of `ogmChapters`); each chapter ends where the next starts. */
export function parseOgmChapters(text: string, durationSeconds: number | null = null): Chapter[] {
  const starts = new Map<string, number>()
  const names = new Map<string, string>()
  for (const line of text.split(/\r?\n/)) {
    const m = /^CHAPTER(\d+)(NAME)?=(.*)$/i.exec(line.trim())
    if (!m) continue
    if (m[2]) names.set(m[1], m[3].trim())
    else {
      const t = /^(\d+):(\d{2}):(\d{2})(?:[.,](\d+))?$/.exec(m[3].trim())
      if (t) starts.set(m[1], Number(t[1]) * 3600 + Number(t[2]) * 60 + Number(t[3]) + (t[4] ? Number(`0.${t[4]}`) : 0))
    }
  }
  const ordered = [...starts.entries()].sort((a, b) => a[1] - b[1])
  return ordered.map(([n, start], i) => ({ start, end: ordered[i + 1]?.[1] ?? durationSeconds, title: names.get(n) || null }))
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

/** Disc menus, logos and blank clips (Blu-ray rips have many): not songs. */
const MIN_SONG_SECONDS = 10

const isTitle = (title: string | null | undefined): title is string => Boolean(title && title.trim() && !GENERIC.test(title.trim()))

/** A file's song from its name: "07. Song.mkv", or "Band - Song - Show.mp4" (three parts: the middle one). */
function songFromName(relPath: string): string | null {
  const base = (relPath.split("/").pop() ?? relPath).replace(/_/g, " ")
  if (TRACK_PREFIX.test(base)) return trackTitle(relPath) || null
  const parts = base.replace(/\.[a-z0-9]{2,4}$/i, "").split(/\s+[-–—]\s+/).map((p) => p.trim()).filter(Boolean)
  return parts.length === 3 ? parts[1] : null
}

/** A part's heading: the file's name, unless it's only a number ("00031.m2ts" on a disc rip). */
function partLabel(relPath: string): string | null {
  const label = trackTitle(relPath)
  return label && !/^\d+$/.test(label) ? label : null
}

/**
 * Chapters that can name songs: real titles in most of them (≥ 3), or one titled chapter (a song file
 * named by a "<video>.chapters.txt" beside it, e.g. a Blu-ray rip's "00012.m2ts").
 */
export function usableChapters(chapters: Chapter[]): Chapter[] | null {
  if (named(chapters)) return chapters
  return chapters.length === 1 && isTitle(chapters[0].title) ? chapters : null
}

/**
 * The setlist from a concert's files, in file order. Each file adds its named chapters (one part per
 * file), or one song: from a single titled chapter, or from its name ("07. Song", "Band - Song - Show").
 * Songs from names count only when most of the files look like songs, so a film with a bonus clip
 * doesn't get a one-line "setlist".
 */
export function buildSetlist(files: FileIn[]): Setlist | null {
  const sorted = [...files].sort((a, b) => a.rel_path.localeCompare(b.rel_path, undefined, { numeric: true }))
  const real = sorted.filter((f) => f.duration_seconds === null || f.duration_seconds >= MIN_SONG_SECONDS)
  const several = real.length > 1
  const parts: SetlistPart[] = []
  let loose: SetlistEntry[] = []
  let fromChapters = 0
  let fromNames = 0
  const flush = () => {
    if (loose.length) parts.push({ label: null, entries: loose })
    loose = []
  }

  for (const f of real) {
    const chapters = parseChapters(f.chapters)
    if (named(chapters)) {
      flush()
      fromChapters += chapters.length
      parts.push({
        label: several ? partLabel(f.rel_path) : null,
        entries: chapters.map((c, i) => ({
          title: isTitle(c.title) ? c.title.trim() : `#${i + 1}`,
          start: c.start,
          duration: c.end !== null ? Math.max(0, c.end - c.start) : null,
        })),
      })
      continue
    }
    if (!several) continue
    const one = chapters.length === 1 && isTitle(chapters[0].title) ? chapters[0].title.trim() : null
    const title = one ?? songFromName(f.rel_path)
    if (!title) continue
    if (one) fromChapters++
    else fromNames++
    loose.push({ title, start: null, duration: f.duration_seconds })
  }
  flush()

  const total = fromChapters + fromNames
  if (total < 2) return null
  // Only names: at least two songs, and most of the real files.
  if (fromChapters === 0 && fromNames < Math.max(2, Math.ceil(real.length * 0.6))) return null
  return { source: fromChapters > 0 ? "chapters" : "files", parts }
}

/** 3723 → "1:02:03", 185 → "3:05". */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = String(s % 60).padStart(2, "0")
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`
}
