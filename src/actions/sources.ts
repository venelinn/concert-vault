"use server"

// Source actions (contracts/server-interface.md "Sources").

import { readdir } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { revalidatePath } from "next/cache"
import { deleteCachedArtwork } from "@/lib/artwork/cache"
import { getDb } from "@/lib/db/connection"
import {
  getSource,
  insertSource,
  isOnline,
  listSources,
  listSourcesWithCounts,
  nameTaken,
  relocateSource as relocateSourceRow,
  removeSource as removeSourceRow,
  renameSource as renameSourceRow,
  setHomeVideos,
  setWriteSidecars,
  sourceArtworkCacheKeys,
} from "@/lib/db/sources"
import { err, ok, type Result } from "@/lib/result"
import { findOverlap, resolveSourcePath } from "@/lib/sources/paths"

export type FolderListing = { path: string; parent: string | null; folders: string[]; shortcuts: { label: string; path: string }[] }

/** Folder browser (research R2). Read-only; hidden folders skipped. */
export async function listFolders(requested?: string): Promise<Result<{ listing: FolderListing }>> {
  const home = os.homedir()
  const target = path.resolve(requested?.trim() || home)
  let entries
  try {
    entries = await readdir(target, { withFileTypes: true })
  } catch {
    return err("folderUnreadable", { path: target })
  }
  const folders = entries
    .filter((e) => (e.isDirectory() || e.isSymbolicLink()) && !e.name.startsWith("."))
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }))

  const shortcuts = [{ label: "home", path: home }]
  try {
    const volumes = await readdir("/Volumes", { withFileTypes: true })
    for (const v of volumes) if (!v.name.startsWith(".")) shortcuts.push({ label: v.name, path: path.join("/Volumes", v.name) })
  } catch {
    // Not macOS, or no external volumes.
  }
  const parent = path.dirname(target) === target ? null : path.dirname(target)
  return ok({ listing: { path: target, parent, folders, shortcuts } })
}

function uniqueName(base: string, exceptId?: string): string {
  const db = getDb()
  let name = base.trim().slice(0, 80) || "Source"
  let n = 2
  while (nameTaken(db, name, exceptId)) name = `${base.trim().slice(0, 74)} (${n++})`
  return name
}

async function validateFolder(input: string, exceptId?: string): Promise<Result<{ path: string }>> {
  const checked = await resolveSourcePath(input)
  if (!checked.ok) return err(checked.error)
  const conflict = findOverlap(checked.path, listSources(getDb()), exceptId)
  if (conflict) return err("overlap", { name: conflict.name })
  return ok({ path: checked.path })
}

export async function addSource(input: { path: string; name?: string }): Promise<Result<{ sourceId: string }>> {
  const valid = await validateFolder(input.path)
  if (!valid.ok) return valid
  const sourceId = insertSource(getDb(), { path: valid.path, name: uniqueName(input.name || path.basename(valid.path)) })
  revalidatePath("/", "layout")
  return ok({ sourceId })
}

export async function renameSource(input: { id: string; name: string }): Promise<Result> {
  const db = getDb()
  const name = input.name.trim()
  if (!getSource(db, input.id)) return err("sourceNotFound")
  if (name.length < 1 || name.length > 80) return err("nameLength")
  if (nameTaken(db, name, input.id)) return err("nameTaken")
  renameSourceRow(db, input.id, name)
  revalidatePath("/", "layout")
  return ok()
}

export async function relocateSource(input: { id: string; path: string }): Promise<Result> {
  if (!getSource(getDb(), input.id)) return err("sourceNotFound")
  const valid = await validateFolder(input.path, input.id)
  if (!valid.ok) return valid
  relocateSourceRow(getDb(), input.id, valid.path)
  revalidatePath("/", "layout")
  return ok()
}

/** Without `confirm`, only reports what would be lost; files on disk are never touched. */
export async function removeSource(input: { id: string; confirm?: boolean }): Promise<Result<{ needsConfirm?: boolean; concerts?: number; withNotes?: number }>> {
  const db = getDb()
  const source = listSourcesWithCounts(db).find((s) => s.id === input.id)
  if (!source) return err("sourceNotFound")
  if (!input.confirm) return ok({ needsConfirm: true, concerts: source.concerts, withNotes: source.withNotes })
  const cacheKeys = sourceArtworkCacheKeys(db, input.id)
  removeSourceRow(db, input.id)
  await deleteCachedArtwork(cacheKeys)
  revalidatePath("/", "layout")
  return ok()
}

export type SourceSummary = {
  id: string
  name: string
  path: string
  online: boolean
  concerts: number
  withNotes: number
  lastSyncedAt: string | null
  writeSidecars: boolean
  homeVideos: boolean
}

export async function getSources(): Promise<SourceSummary[]> {
  const rows = listSourcesWithCounts(getDb())
  return Promise.all(
    rows.map(async (s) => ({
      id: s.id,
      name: s.name,
      path: s.path,
      online: await isOnline(s.path),
      concerts: s.concerts,
      withNotes: s.withNotes,
      lastSyncedAt: s.last_synced_at,
      writeSidecars: s.write_sidecars === 1,
      homeVideos: s.home_videos === 1,
    })),
  )
}

/** Spec 018: the folder holds home videos, kept out of Concerts (items typed by hand stay as they are). */
export async function setSourceHomeVideos(input: { id: string; on: boolean }): Promise<Result> {
  const db = getDb()
  if (!getSource(db, input.id)) return err("sourceNotFound")
  setHomeVideos(db, input.id, input.on)
  revalidatePath("/", "layout")
  return ok()
}

/** Turns sidecar writing on/off for a source (Constitution IV v2.0.0 opt-in). */
export async function setSourceSidecars(input: { id: string; on: boolean }): Promise<Result> {
  if (!getSource(getDb(), input.id)) return err("sourceNotFound")
  setWriteSidecars(getDb(), input.id, input.on)
  revalidatePath("/settings/sources")
  return ok()
}
