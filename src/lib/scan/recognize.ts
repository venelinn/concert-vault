// Pure concert recognition over a directory tree (FR-002). No filesystem access here.

import { dateInFileName } from "../parse/name.ts"
import { classify, isDiscFolder, isTrailerFile } from "./media-types.ts"
import { showEpisodes, type EpisodeInfo } from "../shows/episodes.ts"

export type FileEntry = { name: string; relPath: string; size: number; mtimeMs: number }

export type DirNode = {
  name: string
  /** "" for the source root; otherwise "/"-separated relative to the source. */
  relPath: string
  files: FileEntry[]
  dirs: DirNode[]
}

export type Candidate = {
  relPath: string
  kind: "folder" | "file"
  /** Name the details parser reads (folder name, or file name for single-file concerts). */
  name: string
  mediaFiles: FileEntry[]
  imageFiles: FileEntry[]
  /** Kodi/Jellyfin sidecar metadata (FR-055). */
  nfoFiles: FileEntry[]
  /** An episode of a TV show folder (spec 013, rule 2b). */
  episode?: EpisodeInfo
  /** Rule 3a: media in the concert's "Extras" / "Bonus" folders, played apart from the show. */
  extraFiles?: FileEntry[]
}

/** Rule 3a: a concert's sub-folder of bonus material ("EXTRAS", "Bonus tracks", "Special Features"). */
const EXTRAS_FOLDER = /^(extras?|bonus(es)?( (tracks?|features?|material|videos?|content))?|featurettes?|special features?|behind the scenes|trailers?)$/i

export function isExtrasFolder(name: string): boolean {
  return EXTRAS_FOLDER.test(name.trim())
}

const media = (files: FileEntry[]) => files.filter((f) => {
  const kind = classify(f.name)
  return kind === "audio" || kind === "video"
})
const images = (files: FileEntry[]) => files.filter((f) => classify(f.name) === "image")
const nfos = (files: FileEntry[]) => files.filter((f) => classify(f.name) === "nfo")

const stem = (name: string) => name.replace(/\.[^.]+$/, "")

/** A loose media file plus its same-name sidecars: `<stem>.nfo`, `<stem>-poster.jpg`, `<stem>-fanart.jpg`, `<stem>.jpg`. */
function fileCandidate(file: FileEntry, siblings: FileEntry[] = []): Candidate {
  const base = stem(file.name).toLowerCase()
  const own = siblings.filter((s) => {
    const sb = stem(s.name).toLowerCase()
    return sb === base || sb === `${base}-poster` || sb === `${base}-fanart` || sb === `${base}-backdrop`
  })
  return {
    relPath: file.relPath,
    kind: "file",
    name: file.name,
    mediaFiles: [file],
    imageFiles: images(own),
    nfoFiles: nfos(own),
  }
}

/** Rule 2: two or more media files directly in the folder carry different dates in their names. */
function isFolderOfShows(direct: FileEntry[]): boolean {
  if (direct.length < 2) return false
  const dates = new Set(direct.map((f) => dateInFileName(f.name)).filter((d): d is string => d !== null))
  return dates.size >= 2
}

/**
 * Spec 018: in a Home videos folder every video is its own item (a wedding folder holds the film, the
 * intro and a dance: each gets its own details). Disc and extras folders aren't special there.
 */
export type RecognizeOptions = { eachFile?: boolean }

function visit(dir: DirNode, out: Candidate[], options: RecognizeOptions = {}): void {
  const direct = media(dir.files)
  if (options.eachFile) {
    for (const f of direct) out.push(fileCandidate(f, dir.files))
    for (const d of dir.dirs) visit(d, out, options)
    return
  }
  const discDirs = dir.dirs.filter((d) => isDiscFolder(d.name))
  const otherDirs = dir.dirs.filter((d) => !isDiscFolder(d.name))

  // Rule 2b (spec 013): a folder of episodes is a TV show; each episode is its own item.
  const markedShow = dir.files.some((f) => f.name.toLowerCase() === "tvshow.nfo")
  const episodes = dir.relPath ? showEpisodes(dir.name, direct.map((f) => f.name), markedShow) : null
  if (episodes) {
    for (const f of direct) out.push({ ...fileCandidate(f, dir.files), episode: episodes.get(f.name) })
    for (const d of dir.dirs) visit(d, out)
    return
  }

  if (isFolderOfShows(direct)) {
    // Rule 2: each media file is its own concert; disc-looking sub-folders are treated as normal folders.
    for (const f of direct) out.push(fileCandidate(f, dir.files))
    for (const d of dir.dirs) visit(d, out)
    return
  }

  const discMedia = discDirs.flatMap((d) => collectAll(d, media))
  if (direct.length + discMedia.length > 0) {
    // Rule 3: the folder is one concert, including its disc sub-folders.
    // Rule 3a: its extras folders belong to it too, as extras (not part of the show).
    const extrasDirs = otherDirs.filter((d) => isExtrasFolder(d.name))
    // A trailer beside the show is an extra too; a folder holding only a trailer keeps it as its media.
    const trailers = direct.filter((f) => isTrailerFile(f.name))
    const show = direct.filter((f) => !isTrailerFile(f.name))
    const looseTrailers = show.length + discMedia.length > 0 ? trailers : []
    const extraFiles = [...looseTrailers, ...extrasDirs.flatMap((d) => collectAll(d, media))]
    out.push({
      relPath: dir.relPath,
      kind: "folder",
      name: dir.name,
      mediaFiles: [...(looseTrailers.length > 0 ? show : direct), ...discMedia],
      imageFiles: [...images(dir.files), ...discDirs.flatMap((d) => collectAll(d, images))],
      nfoFiles: nfos(dir.files),
      ...(extraFiles.length > 0 ? { extraFiles } : {}),
    })
    for (const d of otherDirs) if (!extrasDirs.includes(d)) visit(d, out)
    return
  }
  // A disc folder without a concert parent is just a folder (so is an extras folder).
  for (const d of discDirs) visit(d, out)
  for (const d of otherDirs) visit(d, out)
}

function collectAll(dir: DirNode, pick: (files: FileEntry[]) => FileEntry[]): FileEntry[] {
  return [...pick(dir.files), ...dir.dirs.flatMap((d) => collectAll(d, pick))]
}

/** Applies FR-002 rules 1–3a to a source tree. */
export function recognize(root: DirNode, options: RecognizeOptions = {}): Candidate[] {
  const out: Candidate[] = []
  // Rule 1: media files directly in the source folder are each one concert.
  for (const f of media(root.files)) out.push(fileCandidate(f, root.files))
  for (const d of root.dirs) visit(d, out, options)
  return out
}
