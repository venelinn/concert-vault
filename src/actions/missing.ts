"use server"

// Catalog → a Stats gap → Ignore / Stop ignoring one concert's missing detail (src/lib/db/missing-ignore.ts).
// Dev-only, like every other catalog change.

import { revalidatePath } from "next/cache"
import { getDb } from "@/lib/db/connection"
import { EDITING_ENABLED } from "@/lib/edit-mode"
import { isIgnorable, setDetailIgnored } from "@/lib/db/missing-ignore"
import { err, ok, type Result } from "@/lib/result"

export async function ignoreMissing(input: { concertId: string; field: string; ignore: boolean }): Promise<Result> {
  if (!EDITING_ENABLED) return err("readOnly")
  if (!isIgnorable(input.field)) return err("invalidField")
  const db = getDb()
  if (!db.prepare("SELECT 1 FROM concert WHERE id = ?").get(input.concertId)) return err("concertNotFound")
  setDetailIgnored(db, input.concertId, input.field, input.ignore)
  revalidatePath("/", "layout")
  return ok()
}
