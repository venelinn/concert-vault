// Chapters: Concert Vault doesn't draft chapters itself. It starts the owner's separate
// `concert-chapters` app for one video and shows that app's page; the app keeps its drafts in its own
// folder. Concert Vault reads the finished chapter file back only when the owner saves it
// (src/actions/chapters.ts → src/lib/sidecar/write.ts). Uses spawn without a shell, so paths are
// never interpreted. The app listens on this Mac only (127.0.0.1) behind a one-time key.

import { spawn, type ChildProcess } from "node:child_process"
import { statSync } from "node:fs"
import { access, constants, readFile } from "node:fs/promises"
import path from "node:path"
import { classify } from "../scan/media-types.ts"

/** Shorter videos are clips, not concerts worth splitting into songs. */
export const MIN_VIDEO_SECONDS = 20 * 60
const START_TIMEOUT_MS = 20_000
const PAGE_LINE = /^Page: (http:\/\/127\.0\.0\.1:\d+\/\?k=[0-9a-f]+)\s*$/m

/** Where the concert-chapters project lives: `CONCERT_CHAPTERS_HOME`, or the folder beside this one. */
export function toolHome(): string {
  return path.resolve(process.env.CONCERT_CHAPTERS_HOME ?? path.join(process.cwd(), "..", "concert-chapters"))
}

export function toolBinary(): string {
  return path.join(toolHome(), "rust", "target", "release", "concert-chapters")
}

export async function toolInstalled(): Promise<boolean> {
  try {
    await access(toolBinary(), constants.X_OK)
    return true
  } catch {
    return false
  }
}

/**
 * The video to chapter: the concert's longest video file, if it is long enough to be a concert or
 * already has chapters of its own (a short film cut into "Episode 1, 2, 3" still wants their names).
 */
export function mainVideo(files: VideoFile[]): string | null {
  const videos = qualifying(files)
  if (videos.length === 0) return null
  return videos.reduce((a, b) => ((b.duration_seconds ?? 0) > (a.duration_seconds ?? 0) ? b : a)).rel_path
}

/**
 * Every video of the concert that can be chaptered, in name order ("DVD1" before "DVD2", "Part 2"
 * before "Part 10"). A concert on two discs has two: each gets its own chapters.
 */
export function chapterVideos(files: VideoFile[]): string[] {
  return qualifying(files)
    .map((f) => f.rel_path)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }))
}

type VideoFile = { rel_path: string; duration_seconds: number | null; chapters?: unknown }

function qualifying(files: VideoFile[]): VideoFile[] {
  const hasChapters = (chapters: unknown) => (typeof chapters === "string" ? chapters.length > 2 : Array.isArray(chapters) && chapters.length > 0)
  return files.filter((f) => classify(f.rel_path) === "video" && ((f.duration_seconds ?? 0) >= MIN_VIDEO_SECONDS || hasChapters(f.chapters)))
}

/** Folder (inside the tool's own project) holding one concert's drafts. */
function outDir(concertId: string): string {
  return path.join("out", "vault", concertId)
}

/** The chapter file the tool keeps up to date while the owner corrects the draft. */
export function draftPath(concertId: string, videoPath: string): string {
  return path.join(toolHome(), outDir(concertId), path.basename(videoPath).replace(/\.[^./]+$/, "") + ".chapters.txt")
}

export async function readDraft(concertId: string, videoPath: string): Promise<string | null> {
  return readFile(draftPath(concertId, videoPath), "utf8").catch(() => null)
}

export type ChaptersRequest = {
  concertId: string
  videoPath: string
  artist: string | null
  date: string | null
  venue: string | null
  city: string | null
}

/** What the tool is started with. Only artist, date, venue and city are passed for its lookups. */
export function toolArgs(request: ChaptersRequest): string[] {
  const args = ["app", request.videoPath, "--no-open", "--out", outDir(request.concertId)]
  const add = (flag: string, value: string | null) => {
    if (value?.trim()) args.push(flag, value.trim())
  }
  add("--artist", request.artist)
  // The catalog also stores "YYYY-MM"; the tool takes a full date or a year.
  add("--date", request.date && /^\d{4}-\d{2}$/.test(request.date) ? request.date.slice(0, 4) : request.date)
  add("--venue", request.venue)
  add("--city", request.city)
  return args
}

/** The address the tool prints once its page is up, or null while it hasn't yet. */
export function pageUrl(output: string): string | null {
  return PAGE_LINE.exec(output)?.[1] ?? null
}

/** `built` is the app's build time when the session started: a rebuilt app means a stale session. */
type Session = { concertId: string; videoPath: string; child: ChildProcess; url: Promise<string>; built: number }

function builtAt(): number {
  try {
    return statSync(toolBinary()).mtimeMs
  } catch {
    return 0
  }
}

/**
 * The running session for this concert (and this video of it, when one is named), unless the app was
 * rebuilt since it started (then it is closed).
 */
function liveSession(concertId: string, videoPath?: string): Session | null {
  const current = store.__chaptersSession
  if (!current || current.concertId !== concertId || current.child.exitCode !== null) return null
  if (videoPath !== undefined && current.videoPath !== videoPath) return null
  if (current.built !== builtAt()) {
    stopSession()
    return null
  }
  return current
}

// One session at a time, kept across dev reloads.
const store = globalThis as typeof globalThis & { __chaptersSession?: Session | null; __chaptersExitHook?: boolean }

/** The page address of the session already open for this concert (and video, when named), or null. Starts nothing. */
export function openSession(concertId: string, videoPath?: string): Promise<string> | null {
  return liveSession(concertId, videoPath)?.url ?? null
}

export function stopSession(): void {
  const session = store.__chaptersSession
  store.__chaptersSession = null
  if (session && session.child.exitCode === null) session.child.kill()
}

/**
 * Starts the tool for one video of a concert (or reuses the session already open for it) and resolves
 * with the address of its page. Opening another concert, or another video of this one, closes the
 * previous session.
 */
export function startSession(request: ChaptersRequest): Promise<string> {
  const current = liveSession(request.concertId, request.videoPath)
  if (current) return current.url
  stopSession()
  const built = builtAt()

  const child = spawn(toolBinary(), toolArgs(request), { cwd: toolHome(), stdio: ["ignore", "ignore", "pipe"] })
  const url = new Promise<string>((resolve, reject) => {
    let output = ""
    let settled = false
    const fail = () => {
      if (settled) return
      settled = true
      if (store.__chaptersSession?.child === child) store.__chaptersSession = null
      if (child.exitCode === null) child.kill()
      reject(new Error("chapters tool did not start"))
    }
    const timer = setTimeout(fail, START_TIMEOUT_MS)
    child.stderr?.setEncoding("utf8")
    // Keeps reading after the address arrives, so the tool never blocks on a full pipe.
    child.stderr?.on("data", (chunk: string) => {
      if (settled) return
      output += chunk
      const found = pageUrl(output)
      if (!found) return
      settled = true
      clearTimeout(timer)
      resolve(found)
    })
    child.once("error", () => {
      clearTimeout(timer)
      fail()
    })
    child.once("exit", () => {
      clearTimeout(timer)
      if (store.__chaptersSession?.child === child) store.__chaptersSession = null
      fail()
    })
  })
  // A failed start is reported to whoever awaits it; this stops Node flagging it as unhandled.
  url.catch(() => {})
  store.__chaptersSession = { concertId: request.concertId, videoPath: request.videoPath, child, url, built }
  if (!store.__chaptersExitHook) {
    store.__chaptersExitHook = true
    process.once("exit", stopSession)
  }
  return url
}
