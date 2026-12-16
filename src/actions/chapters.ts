"use server"

// Chapters: open the owner's concert-chapters app for one concert, and save the chapter file it
// produced next to the video. Editing only (dev). The app looks the song list up online with the
// artist, date, venue and city, so it needs the same opt-in as every other lookup.

import { revalidatePath } from "next/cache"
import { access } from "node:fs/promises"
import path from "node:path"
import { adoptConvertedFile, adoptFileChapters } from "@/lib/chapters/refresh"
import { mainVideo, openSession, readDraft, startSession, stopSession, toolInstalled } from "@/lib/chapters/tool"
import { clearReview } from "@/lib/db/chapter-review"
import { effective, getConcert, listMediaFiles } from "@/lib/db/concerts"
import { getDb } from "@/lib/db/connection"
import { getSettings } from "@/lib/db/settings"
import { getSource, isOnline } from "@/lib/db/sources"
import { EDITING_ENABLED } from "@/lib/edit-mode"
import { absoluteTargets } from "@/lib/play/vlc"
import { err, ok, type Result } from "@/lib/result"
import { everyChapterNamed, parseOgmChapters } from "@/lib/setlist"
import { writeChapterFile } from "@/lib/sidecar/write"

type Target = { relPath: string; absPath: string; durationSeconds: number | null; named: boolean }

async function target(concertId: string): Promise<Result<{ target: Target }>> {
  const db = getDb()
  const concert = getConcert(db, concertId)
  if (!concert) return err("concertNotFound")
  const source = getSource(db, concert.source_id)
  if (!source || !(await isOnline(source.path)) || concert.status === "missing") return err("sourceOffline")
  const files = listMediaFiles(db, concertId)
  const relPath = mainVideo(files)
  const absPath = relPath ? absoluteTargets(source.path, [relPath])[0] : undefined
  if (!relPath || !absPath) return err("chaptersNoVideo")
  const file = files.find((f) => f.rel_path === relPath)
  return ok({ target: { relPath, absPath, durationSeconds: file?.duration_seconds ?? null, named: !!file && everyChapterNamed(file) } })
}

/**
 * What is already there for this concert, without starting anything: the page of a session that is
 * still open, whether a draft was made before, and whether opening is quick (a draft, or a video
 * whose chapters already have names: the app opens those as they are, with nothing to draft).
 */
export async function chaptersState(concertId: string): Promise<Result<{ url: string | null; hasDraft: boolean; quick: boolean }>> {
  if (!EDITING_ENABLED) return err("readOnly")
  const url = await (openSession(concertId) ?? Promise.resolve(null)).catch(() => null)
  const found = await target(concertId)
  const hasDraft = found.ok && (await readDraft(concertId, found.target.absPath)) !== null
  return ok({ url, hasDraft, quick: hasDraft || (found.ok && found.target.named) })
}

/** Starts the app for this concert's video and returns the address of its page. */
export async function openChapters(concertId: string): Promise<Result<{ url: string }>> {
  if (!EDITING_ENABLED) return err("readOnly")
  const db = getDb()
  if (!getSettings(db).online_artwork) return err("onlineOff")
  if (!(await toolInstalled())) return err("chaptersToolMissing")
  const found = await target(concertId)
  if (!found.ok) return found
  const concert = getConcert(db, concertId)
  if (!concert) return err("concertNotFound")
  const e = effective(concert)
  try {
    return ok({ url: await startSession({ concertId, videoPath: found.target.absPath, artist: e.artist, date: e.date, venue: e.venue, city: e.city }) })
  } catch {
    return err("chaptersStartFailed")
  }
}

/** Explicit owner action: writes "<video>.chapters.txt" beside the video and updates the setlist. */
export async function saveChapters(concertId: string): Promise<Result<{ count: number }>> {
  if (!EDITING_ENABLED) return err("readOnly")
  const found = await target(concertId)
  if (!found.ok) return found
  const text = await readDraft(concertId, found.target.absPath)
  const chapters = text ? parseOgmChapters(text, found.target.durationSeconds) : []
  if (chapters.length === 0) return err("chaptersNoDraft")
  const outcome = await writeChapterFile(getDb(), concertId, found.target.relPath, chapters)
  if ("error" in outcome) return err(outcome.error === "offline" ? "sourceOffline" : "concertNotFound")
  if (outcome.result === "skipped-not-ours") return err("chaptersFileNotOurs")
  // Fixed: a flag from the TV (spec 010) is done.
  clearReview(getDb(), concertId)
  revalidatePath("/", "layout")
  return ok({ count: chapters.length })
}

/** After the app wrote chapters into the video: reads them from the file, so the concert shows them. */
export async function refreshChapters(concertId: string): Promise<Result<{ count: number }>> {
  if (!EDITING_ENABLED) return err("readOnly")
  const found = await target(concertId)
  if (!found.ok) return found
  const count = await adoptFileChapters(getDb(), concertId, found.target.relPath, found.target.absPath)
  if (count > 0) {
    clearReview(getDb(), concertId)
    revalidatePath("/", "layout")
  }
  return ok({ count })
}

/**
 * After the app converted the video to MKV and the original went to the Trash: the concert's video is
 * the MKV from now on. Only names are taken from the app, and only this exact swap is accepted: the
 * same folder, the same name with ".mkv", the MKV there and the original gone.
 */
export async function adoptConvertedVideo(concertId: string, input: { from: string; to: string }): Promise<Result<{ count: number }>> {
  if (!EDITING_ENABLED) return err("readOnly")
  const found = await target(concertId)
  if (!found.ok) return found
  const { relPath, absPath } = found.target
  const expected = path.basename(relPath).replace(/\.[^./]+$/, "") + ".mkv"
  if (input.from !== path.basename(relPath) || input.to !== expected || /\.mkv$/i.test(relPath)) return err("chaptersConvertedNotFound")
  const newAbs = path.join(path.dirname(absPath), expected)
  const newRel = path.posix.join(path.posix.dirname(relPath), expected)
  const originalGone = await access(absPath).then(
    () => false,
    () => true,
  )
  if (!originalGone) return err("chaptersConvertedNotFound")
  const db = getDb()
  if (!(await adoptConvertedFile(db, concertId, relPath, newRel, newAbs))) return err("chaptersConvertedNotFound")
  const count = await adoptFileChapters(db, concertId, newRel, newAbs)
  if (count > 0) clearReview(db, concertId)
  revalidatePath("/", "layout")
  return ok({ count })
}

/** Leaving the Chapters page: closes the app if it is still open for this concert (its drafts stay). */
export async function closeChapters(concertId: string): Promise<Result> {
  if (!EDITING_ENABLED) return err("readOnly")
  if (openSession(concertId)) stopSession()
  return ok()
}

/**
 * Settings → Chapters "Dismiss": the owner looked and the chapters are fine (spec 010). Owner viewing
 * data, so it isn't limited to editing (constitution 3.1.0).
 */
export async function dismissReview(concertId: string): Promise<Result> {
  if (!getConcert(getDb(), concertId)) return err("concertNotFound")
  clearReview(getDb(), concertId)
  revalidatePath("/", "layout")
  return ok()
}
