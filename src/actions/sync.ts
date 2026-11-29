"use server"

// Sync actions (contracts/server-interface.md "Syncing"). Syncs only start when the owner asks (FR-008).

import { revalidatePath } from "next/cache"
import { getDb } from "@/lib/db/connection"
import { err, ok, type Result } from "@/lib/result"
import { collectArtwork } from "@/lib/artwork/collect"
import { saveConcertSidecars } from "@/lib/sidecar/write"
import { cancelSync as cancelRunner, setAfterMergeHook, startSync as startRunner } from "@/lib/scan/runner"

export async function startSync(input: { sourceId?: string } = {}): Promise<Result<{ runId: string }>> {
  // Artwork is collected right after each concert is merged (FR-033 steps 1–3).
  setAfterMergeHook(async (args) => {
    await collectArtwork(args)
    // Opt-in per source: write Kodi/Jellyfin sidecars next to the media (FR-055).
    if (args.source.write_sidecars === 1) await saveConcertSidecars(args.db, args.concertId)
  })
  const started = startRunner(getDb(), input.sourceId)
  if (!started.ok) return err(started.error)
  // Refresh server-rendered pages once the run ends; progress is polled meanwhile.
  started.done.then(() => revalidatePath("/", "layout")).catch(() => undefined)
  return ok({ runId: started.runId })
}

/** Stops the running sync after its current batch. Nothing is marked missing for a cancelled sync. */
export async function cancelSync(): Promise<Result> {
  return cancelRunner() ? ok() : err("noSyncRunning")
}
