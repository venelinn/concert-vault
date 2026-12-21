// Settings → Collections → "Look up TMDb details" (spec 012 FR-002): fills the TMDb details cache for
// matched concerts, a batch at a time, by TMDb id only (through src/lib/online/http.ts).

import type { Db } from "../db/connection.ts"
import { getSettings } from "../db/settings.ts"
import { assertOnline } from "../online/http.ts"
import { tmdbFacts } from "../online/providers.ts"
import { missingFacts, saveFacts } from "./repo.ts"

export const LOOKUP_BATCH = 60

/** Looks up to `limit` films; answers how many were done, failed, and are still left. */
export async function lookUpFacts(db: Db, limit = LOOKUP_BATCH): Promise<{ done: number; failed: number; left: number }> {
  assertOnline()
  const key = getSettings(db).tmdb_api_key
  if (!key) throw new Error("noTmdbKey")
  const todo = missingFacts(db)
  let done = 0
  let failed = 0
  for (const id of todo.slice(0, limit)) {
    const facts = await tmdbFacts(key, id)
    if (facts) {
      saveFacts(db, id, facts)
      done++
    } else failed++
  }
  return { done, failed, left: Math.max(0, todo.length - done) }
}
