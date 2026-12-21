"use server"

// Collections (spec 012). The ticks are a viewing preference and work in production too (FR-007);
// answering suggestions and looking up TMDb details change catalog data, so they're editing-only.

import { revalidatePath } from "next/cache"
import { DOCUMENTARY } from "@/lib/collections/build"
import { SERIES } from "@/lib/collections/definitions"
import { lookUpFacts } from "@/lib/collections/lookup"
import { markDocumentary, setCollectionShown, setSeriesDecision } from "@/lib/collections/repo"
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
