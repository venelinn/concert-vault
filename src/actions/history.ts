"use server"

// Watch history (spec 007 FR-007). Owner viewing data, so this works in production too
// (constitution 3.1.0): no EDITING_ENABLED gate.

import { revalidatePath } from "next/cache"
import { getDb } from "@/lib/db/connection"
import { clearHistory } from "@/lib/history/sessions"
import { ok, type Result } from "@/lib/result"

export async function clearWatchHistory(): Promise<Result<{ removed: number }>> {
  const removed = clearHistory(getDb())
  revalidatePath("/settings/stats", "layout")
  return ok({ removed })
}
