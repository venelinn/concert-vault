"use server"

// TV shows (spec 013). Looking descriptions up online changes catalog data, so it's editing-only.

import { revalidatePath } from "next/cache"
import { getDb } from "@/lib/db/connection"
import { EDITING_ENABLED } from "@/lib/edit-mode"
import { OfflineDisabledError } from "@/lib/online/http"
import { err, ok, type Result } from "@/lib/result"
import { lookUpShow } from "@/lib/shows/lookup"

/** Fills the show's and its episodes' empty descriptions from TMDb. */
export async function lookUpShowDescriptions(showId: string): Promise<Result<{ found: boolean; filled: number }>> {
  if (!EDITING_ENABLED) return err("readOnly")
  try {
    const result = await lookUpShow(getDb(), showId)
    revalidatePath(`/shows/${showId}`)
    return ok(result)
  } catch (e) {
    if (e instanceof OfflineDisabledError) return err("onlineOff")
    if (e instanceof Error && e.message === "noTmdbKey") return err("noTmdbKey")
    throw e
  }
}
