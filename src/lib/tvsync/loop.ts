// Keeps the TV snapshot current (spec 003 research N5, N6): every 60 s while "Publish to the NAS" is on,
// it merges the TVs' viewing files, rebuilds the catalog and publishes only when something the TVs see changed (unchanged snapshots write
// nothing). "Update TV copy" runs the same step at once. Runs inside the app (started from
// instrumentation.ts), one run at a time, sharing state through globalThis so dev reloads keep one loop.

import { access, constants, stat } from "node:fs/promises"
import path from "node:path"
import type { Db } from "../db/connection.ts"
import { getSettings } from "../db/settings.ts"
import { mergeViewing } from "./merge.ts"
import { readMounts, type SmbMount } from "./nas-paths.ts"
import { chapterThumb } from "../tv/thumbs.ts"
import { publish } from "./publish.ts"
import type { MissingPreview } from "./snapshot.ts"

export const PUBLISH_EVERY_MS = 60_000
/** Song previews made in one background batch (≈ 8 a second); the batch publishes when it's done. */
export const PREVIEWS_PER_RUN = 2000

export type PublishStatus = {
  state: "off" | "idle" | "publishing" | "error"
  /** Last successful publish (or check that found nothing new). */
  lastAt: string | null
  version: string | null
  concerts: number
  files: number
  /** An error key from messages/en.json → Errors, with the system's detail for the owner. */
  error: string | null
  detail: string | null
}

type LoopState = {
  status: PublishStatus
  running: Promise<PublishStatus> | null
  timer: ReturnType<typeof setInterval> | null
  /** Making song previews (never two batches at once). */
  previewing: boolean
  /** Previews ffmpeg couldn't make (drive not mounted, no frame there): not retried until restart. */
  failedPreviews: Set<string>
}

const holder = globalThis as typeof globalThis & { __cvPublishLoop?: LoopState }

function state(): LoopState {
  holder.__cvPublishLoop ??= {
    status: { state: "off", lastAt: null, version: null, concerts: 0, files: 0, error: null, detail: null },
    running: null,
    timer: null,
    previewing: false,
    failedPreviews: new Set(),
  }
  // A loop started by older code (dev reload) lacks the newer fields.
  holder.__cvPublishLoop.failedPreviews ??= new Set()
  return holder.__cvPublishLoop
}

export function publishStatus(): PublishStatus {
  return { ...state().status }
}

/**
 * Why [folder] can't be the sync folder, as an error key, or null when it can: it must be an existing,
 * writable folder inside a share the TVs can reach ([mounts]: SMB mounts and this Mac's shared folders).
 */
export async function checkSyncFolder(folder: string, mounts: SmbMount[]): Promise<string | null> {
  if (!path.isAbsolute(folder)) return "notAbsolute"
  try {
    if (!(await stat(folder)).isDirectory()) return "notDirectory"
    await access(folder, constants.W_OK)
  } catch {
    return "syncFolderUnwritable"
  }
  const inside = mounts.some((m) => folder === m.mountPoint || folder.startsWith(m.mountPoint.endsWith("/") ? m.mountPoint : m.mountPoint + "/"))
  return inside ? null : "syncFolderNotShared"
}

/** One publish, unless one is already running (then that one's result). */
export function publishNow(getDb: () => Db): Promise<PublishStatus> {
  const s = state()
  if (s.running) return s.running
  s.running = (async () => {
    const db = getDb()
    const settings = getSettings(db)
    if (!settings.nas_publish || !settings.nas_sync_folder) {
      s.status = { ...s.status, state: "off" }
      return publishStatus()
    }
    s.status = { ...s.status, state: "publishing" }
    try {
      const mounts = await readMounts()
      const problem = await checkSyncFolder(settings.nas_sync_folder, mounts)
      if (problem) {
        s.status = { ...s.status, state: "error", error: problem, detail: settings.nas_sync_folder }
        return publishStatus()
      }
      // TVs' My list and progress first, so the snapshot (and its watermarks) carries them.
      const { merged } = await mergeViewing(db, settings.nas_sync_folder)
      const result = await publish(db, settings.nas_sync_folder, mounts, merged)
      makePreviews(result.missingPreviews, getDb)
      s.status = { state: "idle", lastAt: new Date().toISOString(), version: result.version, concerts: result.concerts, files: result.files, error: null, detail: null }
    } catch (e) {
      s.status = { ...s.status, state: "error", error: "publishFailed", detail: e instanceof Error ? e.message : String(e) }
    }
    return publishStatus()
  })().finally(() => {
    s.running = null
  })
  return s.running
}

/**
 * Makes up to PREVIEWS_PER_RUN missing song previews in the background (one ffmpeg at a time), then
 * publishes at once, so the TVs get a catalog whose setlists all have pictures.
 */
function makePreviews(missing: MissingPreview[], getDb: () => Db): void {
  const s = state()
  if (s.previewing) return
  const batch = missing.filter((p) => !s.failedPreviews.has(`${p.fileId}-${p.second}`)).slice(0, PREVIEWS_PER_RUN)
  if (batch.length === 0) return
  s.previewing = true
  void (async () => {
    let made = 0
    for (const p of batch) {
      if ((await chapterThumb(p.videoPath, p.fileId, p.second)) === null) s.failedPreviews.add(`${p.fileId}-${p.second}`)
      else made++
    }
    return made
  })()
    .finally(() => {
      s.previewing = false
    })
    .then((made) => {
      if (made > 0) void publishNow(getDb)
    })
}

/** Starts the 60-second loop once per process (and publishes right away). */
export function startPublishLoop(getDb: () => Db): void {
  const s = state()
  if (s.timer) return
  s.timer = setInterval(() => void publishNow(getDb), PUBLISH_EVERY_MS)
  // Don't keep the process alive just for this.
  s.timer.unref?.()
  void publishNow(getDb)
}
