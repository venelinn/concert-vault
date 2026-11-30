"use server"
import { EDITING_ENABLED } from "@/lib/edit-mode"

import { revalidatePath } from "next/cache"
import { getDb } from "@/lib/db/connection"
import { err, ok, type Result } from "@/lib/result"
import { saveConcertSidecars, type SidecarOutcome } from "@/lib/sidecar/write"

/** "Save to folder" for one concert (FR-055): explicit owner action, guarded writes. */
export async function saveToFolder(concertId: string): Promise<Result<{ outcomes: SidecarOutcome[] }>> {
  if (!EDITING_ENABLED) return err("readOnly")
  const result = await saveConcertSidecars(getDb(), concertId)
  if (!Array.isArray(result)) return err(result.error === "offline" ? "sourceOffline" : "concertNotFound")
  revalidatePath("/concerts/[slug]", "page")
  return ok({ outcomes: result })
}
