"use server"

// Watched marks from the web (spec 002 US5). Viewing data, not catalog editing: works in production
// too (constitution 3.1.0), so no EDITING_ENABLED gate.

import { revalidatePath } from "next/cache"
import { getDb } from "@/lib/db/connection"
import { clearProgress, markWatched } from "@/lib/db/progress"
import { err, ok, type Result } from "@/lib/result"

export async function setWatched(input: { concertId: string; watched: boolean }): Promise<Result<{ watched: boolean }>> {
  const db = getDb()
  if (input.watched) {
    if (!markWatched(db, input.concertId)) return err("concertNotFound")
  } else {
    clearProgress(db, input.concertId)
  }
  revalidatePath("/", "layout")
  return ok({ watched: input.watched })
}
