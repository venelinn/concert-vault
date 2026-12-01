"use server"

// My list (spec 002 US2). Viewing data, not catalog editing, so this works in production too
// (constitution 3.1.0, research T12): no EDITING_ENABLED gate.

import { revalidatePath } from "next/cache"
import { getDb } from "@/lib/db/connection"
import { addToList, removeFromList } from "@/lib/db/watchlist"
import { err, ok, type Result } from "@/lib/result"

export async function setInMyList(input: { concertId: string; inList: boolean }): Promise<Result<{ inList: boolean }>> {
  const db = getDb()
  if (input.inList) {
    if (!addToList(db, input.concertId)) return err("concertNotFound")
  } else {
    removeFromList(db, input.concertId)
  }
  revalidatePath("/", "layout")
  return ok({ inList: input.inList })
}
