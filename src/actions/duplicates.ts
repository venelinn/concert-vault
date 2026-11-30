"use server"

// Duplicates decisions (FR-025, FR-026). Only the catalog changes; files are never touched (FR-027).

import { revalidatePath } from "next/cache"
import { getDb } from "@/lib/db/connection"
import { clearPreferred, dismissGroup, setPreferred, undismissGroup } from "@/lib/duplicates/queries"
import { EDITING_ENABLED } from "@/lib/edit-mode"
import { err, ok, type Result } from "@/lib/result"

export async function choosePreferred(input: { dupKey: string; concertId: string | null }): Promise<Result> {
  if (!EDITING_ENABLED) return err("readOnly")
  const db = getDb()
  if (input.concertId === null) clearPreferred(db, input.dupKey)
  else if (!setPreferred(db, input.concertId, true)) return err("concertNotFound")
  revalidatePath("/", "layout")
  return ok()
}

export async function markNotDuplicates(dupKey: string): Promise<Result> {
  if (!EDITING_ENABLED) return err("readOnly")
  if (!dismissGroup(getDb(), dupKey)) return err("groupNotFound")
  revalidatePath("/", "layout")
  return ok()
}

export async function restoreGroup(dupKey: string): Promise<Result> {
  if (!EDITING_ENABLED) return err("readOnly")
  undismissGroup(getDb(), dupKey)
  revalidatePath("/", "layout")
  return ok()
}
