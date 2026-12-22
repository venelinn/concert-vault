"use server"

// Collections (spec 012). The ticks are a viewing preference and work in production too (FR-007);
// answering suggestions and looking up TMDb details change catalog data, so they're editing-only.

import { revalidatePath } from "next/cache"
import { DOCUMENTARY } from "@/lib/collections/build"
import { lookUpFacts } from "@/lib/collections/lookup"
import { SERIES, tidy } from "@/lib/collections/definitions"
import { allCollections, applySongList, clearCollectionOrder, getSongList, markDocumentary, setCollectionOrder, setCollectionShown, setSeriesDecision, songListRecords } from "@/lib/collections/repo"
import { parseSongListRecord, songListId, type SongListKind } from "@/lib/collections/song-lists"
import { getDb } from "@/lib/db/connection"
import { EDITING_ENABLED } from "@/lib/edit-mode"
import { OfflineDisabledError } from "@/lib/online/http"
import { err, ok, type Result } from "@/lib/result"

const done = <T extends object>(data?: T) => {
  revalidatePath("/", "layout")
  return ok(data)
}

const concertExists = (id: string) => Boolean(getDb().prepare("SELECT 1 FROM concert WHERE id = ?").get(id))

/** Ticks or unticks a collection: shown on the Playlists page and on the TVs. */
export async function showCollection(input: { id: string; shown: boolean }): Promise<Result> {
  if (!/^[a-z0-9-]{1,80}$/.test(input.id)) return err("invalidRequest")
  setCollectionShown(getDb(), input.id, input.shown)
  return done()
}

/** Yes or no to "this concert is part of this series". */
export async function answerSeries(input: { concertId: string; series: string; yes: boolean }): Promise<Result> {
  if (!EDITING_ENABLED) return err("readOnly")
  if (!SERIES.some((s) => s.slug === input.series)) return err("invalidRequest")
  if (!concertExists(input.concertId)) return err("concertNotFound")
  setSeriesDecision(getDb(), input.concertId, input.series, input.yes ? "yes" : "no")
  return done()
}

/** Yes (type becomes Documentary) or no to TMDb's "this is a documentary". */
export async function answerDocumentary(input: { concertId: string; yes: boolean }): Promise<Result> {
  if (!EDITING_ENABLED) return err("readOnly")
  if (!concertExists(input.concertId)) return err("concertNotFound")
  const db = getDb()
  if (input.yes) markDocumentary(db, input.concertId)
  setSeriesDecision(db, input.concertId, DOCUMENTARY, input.yes ? "yes" : "no")
  return done()
}

/** Looks up a batch of TMDb details; answers how many are left. */
export async function lookUpTmdbDetails(): Promise<Result<{ done: number; failed: number; left: number }>> {
  if (!EDITING_ENABLED) return err("readOnly")
  try {
    return done(await lookUpFacts(getDb()))
  } catch (e) {
    if (e instanceof OfflineDisabledError) return err("onlineOff")
    if (e instanceof Error && e.message === "noTmdbKey") return err("noTmdbKey")
    throw e
  }
}

// ---- Song lists (spec 012 phase 2): owner viewing data like playlists, so no editing gate. ----

/** Ids of the saved song lists, for "Save as smart playlist" to know which exist. */
export async function songListIds(): Promise<string[]> {
  return songListRecords(getDb()).map((l) => l.id)
}

/** Saves "Every <song>" or "Songs with <guest>"; answers its id (the same if it already exists). */
export async function saveSongList(input: { kind: SongListKind; value: string; name: string }): Promise<Result<{ id: string }>> {
  const now = new Date().toISOString()
  const value = input.kind === "guest" ? tidy(input.value) : input.value
  const rec = parseSongListRecord({ id: songListId(input.kind, value), kind: input.kind, value, name: input.name, createdAt: now, updatedAt: now })
  if (!rec) return err("invalidRequest")
  const db = getDb()
  if (!getSongList(db, rec.id)) applySongList(db, rec)
  return done({ id: rec.id })
}

export async function deleteSongList(input: { id: string }): Promise<Result> {
  const db = getDb()
  const list = getSongList(db, input.id)
  if (!list) return err("playlistNotFound")
  const now = new Date().toISOString()
  applySongList(db, { ...list, updatedAt: now, deletedAt: now })
  return done()
}

/**
 * Moves a concert within a collection (FR-008): the owner's order, saved and sent to the TVs. A viewing
 * preference like the ticks, so it works in production too.
 */
export async function moveCollectionItem(input: { id: string; from: number; to: number }): Promise<Result> {
  if (!/^[a-z0-9-]{1,80}$/.test(input.id)) return err("invalidRequest")
  const db = getDb()
  const c = allCollections(db).find((x) => x.id === input.id)
  if (!c) return err("playlistNotFound")
  const ids = [...c.concertIds]
  const { from, to } = input
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= ids.length || to >= ids.length) return err("invalidRequest")
  const [moved] = ids.splice(from, 1)
  ids.splice(to, 0, moved)
  setCollectionOrder(db, input.id, ids)
  return done()
}

/** "Back to date order": forgets the owner's order of a collection. */
export async function resetCollectionOrder(input: { id: string }): Promise<Result> {
  if (!/^[a-z0-9-]{1,80}$/.test(input.id)) return err("invalidRequest")
  clearCollectionOrder(getDb(), input.id)
  return done()
}
