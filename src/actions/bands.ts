"use server"

// Combine artists (FR-063). Dev-only edits, like every other catalog change.

import { revalidatePath } from "next/cache"
import { getDb } from "@/lib/db/connection"
import { EDITING_ENABLED } from "@/lib/edit-mode"
import { ignoreBand as ignoreBandInDb, unignoreBand } from "@/lib/db/bands"
import { bandDisplayName, dismissMergeSuggestion, mergeArtists } from "@/lib/fix/merge"
import { err, ok, type Result } from "@/lib/result"
import { slugify } from "@/lib/slug"

/** Moves every concert of `fromKey` into `toKey`; returns the target band page. */
export async function mergeBands(input: { fromKey: string; toKey: string }): Promise<Result<{ href: string; moved: number }>> {
  if (!EDITING_ENABLED) return err("readOnly")
  const db = getDb()
  const name = bandDisplayName(db, input.toKey)
  if (!name || !bandDisplayName(db, input.fromKey)) return err("bandNotFound")
  const moved = await mergeArtists(db, input.fromKey, input.toKey)
  revalidatePath("/", "layout")
  return ok({ href: `/artists/${slugify(name)}`, moved })
}

export async function notTheSameArtist(input: { fromKey: string; toKey: string }): Promise<Result> {
  if (!EDITING_ENABLED) return err("readOnly")
  dismissMergeSuggestion(getDb(), input.fromKey, input.toKey)
  revalidatePath("/artists")
  return ok()
}

/** Missing band info → Ignore: not a band to look up (see `ignoreBand` in the bands repo); `ignore: false` undoes it. */
export async function ignoreBand(input: { artistKey: string; ignore?: boolean }): Promise<Result> {
  if (!EDITING_ENABLED) return err("readOnly")
  const db = getDb()
  const name = bandDisplayName(db, input.artistKey)
  if (!name) return err("bandNotFound")
  if (input.ignore === false) unignoreBand(db, input.artistKey)
  else ignoreBandInDb(db, input.artistKey, name)
  revalidatePath("/", "layout")
  return ok()
}
