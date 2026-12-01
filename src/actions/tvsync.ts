"use server"

// Settings → TV → TV catalog (spec 003 FR-001, FR-002, FR-008): the folder the TV catalog is published to,
// publishing on/off, "Update TV copy" and the status. Server actions are refused from the network
// (server.ts), so only the Mac itself can call them.

import { revalidatePath } from "next/cache"
import { getDb } from "@/lib/db/connection"
import { saveSetting } from "@/lib/db/settings"
import { err, ok, type Result } from "@/lib/result"
import { checkSyncFolder, publishNow, publishStatus, type PublishStatus } from "@/lib/tvsync/loop"
import { readMounts } from "@/lib/tvsync/nas-paths"

export async function saveTvCatalog(input: { folder: string; enabled: boolean }): Promise<Result<{ status: PublishStatus }>> {
  const folder = input.folder.trim().replace(/\/+$/, "")
  if (input.enabled || folder) {
    const problem = await checkSyncFolder(folder, await readMounts())
    if (problem) return err(problem)
  }
  try {
    const db = getDb()
    saveSetting(db, "nas_sync_folder", folder)
    saveSetting(db, "nas_publish", input.enabled)
  } catch {
    return err("saveFailed")
  }
  revalidatePath("/settings/tv")
  return ok({ status: input.enabled ? await publishNow(getDb) : publishStatus() })
}

/** "Update TV copy": publish now and return the result. */
export async function updateTvCopy(): Promise<Result<{ status: PublishStatus }>> {
  return ok({ status: await publishNow(getDb) })
}

export async function getTvCatalogStatus(): Promise<Result<{ status: PublishStatus }>> {
  return ok({ status: publishStatus() })
}
