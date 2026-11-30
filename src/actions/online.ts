"use server"
import { EDITING_ENABLED } from "@/lib/edit-mode"

// Online settings and fetch (contracts/server-interface.md "Artwork and settings"). Opt-in only.

import { revalidatePath } from "next/cache"
import { getDb } from "@/lib/db/connection"
import { getSettings, saveSetting } from "@/lib/db/settings"
import { startOnlineFetch } from "@/lib/online/fetch"
import { fanartKeyValid, tmdbKeyValid } from "@/lib/online/providers"
import { err, ok, type Result } from "@/lib/result"

export type PublicSettings = { onlineArtwork: boolean; hasTmdbKey: boolean; hasFanartKey: boolean }

export async function getPublicSettings(): Promise<PublicSettings> {
  const s = getSettings(getDb())
  return { onlineArtwork: s.online_artwork, hasTmdbKey: s.tmdb_api_key.length > 0, hasFanartKey: s.fanart_api_key.length > 0 }
}

export async function setOnlineArtwork(enabled: boolean): Promise<Result> {
  try {
    saveSetting(getDb(), "online_artwork", enabled)
  } catch {
    return err("saveFailed")
  }
  revalidatePath("/", "layout")
  return ok()
}

/** Saves the TMDb key after checking it against TMDb's configuration endpoint (no personal data sent). */
export async function saveTmdbKey(key: string): Promise<Result> {
  const db = getDb()
  const trimmed = key.trim()
  if (trimmed && !/^[\w.-]{10,200}$/.test(trimmed)) return err("tmdbKeyInvalid")
  if (trimmed) {
    if (!getSettings(db).online_artwork) return err("onlineOff")
    if (!(await tmdbKeyValid(trimmed))) return err("tmdbKeyInvalid")
  }
  try {
    saveSetting(db, "tmdb_api_key", trimmed)
  } catch {
    return err("saveFailed")
  }
  return ok()
}

/**
 * Saves the fanart.tv personal key after checking it with a fixed, public artist id (no personal
 * data). Bands identified before get their fanart.tv images on the next fetch.
 */
export async function saveFanartKey(key: string): Promise<Result> {
  const db = getDb()
  const trimmed = key.trim()
  if (trimmed && !/^[0-9a-f]{16,64}$/i.test(trimmed)) return err("fanartKeyInvalid")
  if (trimmed) {
    if (!getSettings(db).online_artwork) return err("onlineOff")
    if (!(await fanartKeyValid(trimmed))) return err("fanartKeyInvalid")
  }
  try {
    saveSetting(db, "fanart_api_key", trimmed)
  } catch {
    return err("saveFailed")
  }
  return ok()
}

export async function fetchOnline(input: { concertId?: string } = {}): Promise<Result> {
  if (input.concertId && !EDITING_ENABLED) return err("readOnly")
  const started = startOnlineFetch(getDb(), input)
  return started.ok ? ok() : err(started.error)
}
