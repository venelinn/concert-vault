// TV show folders (spec 013, FR-002 rule 2b): pure, no filesystem access.
// A folder whose media files are all episodes is a show; each file is its own item.

export type EpisodeInfo = {
  /** The show's name (the folder's name). */
  show: string
  season: number
  episode: number
  /** What the episode is about ("Madonna"), from the name; null when it only has a number. */
  subject: string | null
  /** "<Artist> - <Title>" in the name ("Deep Purple - Machine Head"): the artist part. */
  artist: string | null
}

const SXXEYY = /(?:^|[\s._-])s(\d{1,2})[\s._-]?e(\d{1,3})(?=$|[\s._-])/i
const NXNN = /(?:^|[\s._-])(\d{1,2})x(\d{2,3})(?=$|[\s._-])/i
/** Release and quality tags that end an episode's name. */
const RELEASE_TAG = /^(\d{3,4}p|4k|uhd|hdtv|pdtv|web|web-?dl|webrip|bluray|blu-ray|brrip|bdrip|dvdrip|hdrip|x26[45]|h26[45]|h\.26[45]|hevc|avc|xvid|divx|aac\d?(\.\d)?|ac3|eac3|dd[p+]?\d?(\.\d)?|dts|internal|proper|repack|real|limited|amzn|nf|all4|bbc|itv|itvx|hulu|dsnp|atvp|10bit|8bit|multi|subbed)$/i
const stem = (name: string) => name.replace(/\.[^.]+$/, "")
const words = (s: string) => s.replace(/[._]+/g, " ").replace(/\s+/g, " ").trim()
const norm = (s: string) => words(s).toLowerCase()

/** "The.Story.Of.The.Songs.S01E01.Madonna.1080p.HDTV" → season 1, episode 1, subject "Madonna". */
export function numberedEpisode(fileName: string): { season: number; episode: number; subject: string | null } | null {
  const base = stem(fileName)
  const m = SXXEYY.exec(base) ?? NXNN.exec(base)
  if (!m) return null
  const rest = base.slice(m.index + m[0].length).replace(/\[.*?\]/g, " ")
  const subject: string[] = []
  for (const token of rest.split(/[\s._]+/).filter(Boolean)) {
    const clean = token.replace(/-[A-Za-z0-9]+$/, "") // "H264-CBFM" → "H264"
    if (RELEASE_TAG.test(clean) || RELEASE_TAG.test(token)) break
    subject.push(token.replace(/-$/, ""))
  }
  const s = subject.join(" ").trim()
  return { season: Number(m[1]), episode: Number(m[2]), subject: s.length > 0 ? s : null }
}

/** "Classic Albums - Deep Purple - Machine Head.mp4" in "Classic Albums" → "Deep Purple - Machine Head". */
function prefixedRest(folder: string, fileName: string): string | null {
  const f = norm(folder)
  const b = words(stem(fileName))
  if (!f || !b.toLowerCase().startsWith(f)) return null
  const rest = b.slice(f.length).replace(/^\s*[-–—:]\s*/, "").trim()
  return rest && rest !== b ? rest : null
}

/**
 * The episodes of a folder, by file name, when it is a show: two or more media files that are all
 * numbered (S01E03, 1x03), or any media files in a folder marked with a `tvshow.nfo` (the Kodi/Jellyfin
 * convention). Unnumbered episodes of a marked folder are numbered in file-name order; their name is the
 * file name without the show's name in front ("Classic Albums - Deep Purple - Machine Head" → "Deep
 * Purple - Machine Head"). Null for an ordinary concert folder.
 */
export function showEpisodes(folder: string, fileNames: string[], markedShow = false): Map<string, EpisodeInfo> | null {
  if (fileNames.length === 0 || (!markedShow && fileNames.length < 2)) return null
  const show = words(folder)
  const numbered = fileNames.map((n) => [n, numberedEpisode(n)] as const)
  const allNumbered = numbered.every(([, e]) => e !== null) && new Set(numbered.map(([, e]) => `${e!.season}x${e!.episode}`)).size === fileNames.length
  if (!allNumbered && !markedShow) return null
  const sorted = [...fileNames].sort((a, b) => a.localeCompare(b))
  return new Map(
    sorted.map((n, i) => {
      const e = allNumbered ? numberedEpisode(n)! : null
      const subject = e ? e.subject : (prefixedRest(folder, n) ?? words(stem(n))).replace(/\s*\(\d{4}\)\s*$/, "").trim() || null
      const dash = subject ? /^(.+?)\s+[-–—]\s+(.+)$/.exec(subject) : null
      return [n, { show, season: e?.season ?? 1, episode: e?.episode ?? i + 1, subject, artist: dash ? dash[1] : null }]
    }),
  )
}

/** The episode's title: "The Story Of The Songs: Madonna", "Into The Void – Episode 3". */
export function episodeTitle(e: EpisodeInfo): string {
  if (e.subject) return `${e.show}: ${e.subject}`
  return e.season > 1 ? `${e.show} – Season ${e.season}, Episode ${e.episode}` : `${e.show} – Episode ${e.episode}`
}
