"use server"

// Settings → TV (spec 002 US1-B): TV access, pairing codes, paired devices. Like other settings these
// work in production too. Server actions are refused from the network (server.ts), so only the Mac
// itself can call them.

import { revalidatePath } from "next/cache"
import { getDb } from "@/lib/db/connection"
import { saveSetting } from "@/lib/db/settings"
import { clearPairingCode, newPairingCode, removeDevice } from "@/lib/tv/auth"
import { err, ok, type Result } from "@/lib/result"

export async function setTvAccess(enabled: boolean): Promise<Result> {
  try {
    saveSetting(getDb(), "tv_access", enabled)
  } catch {
    return err("saveFailed")
  }
  if (!enabled) clearPairingCode()
  revalidatePath("/settings/tv")
  return ok()
}

/** A fresh 6-digit code, valid 5 minutes; replaces any earlier one. */
export async function createPairingCode(): Promise<Result<{ code: string; expiresAt: number }>> {
  return ok(newPairingCode())
}

export async function cancelPairingCode(): Promise<Result> {
  clearPairingCode()
  return ok()
}

export async function removePairedDevice(id: string): Promise<Result> {
  if (!removeDevice(getDb(), id)) return err("deviceNotFound")
  revalidatePath("/settings/tv")
  return ok()
}
