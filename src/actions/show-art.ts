"use server"

// "Show images" on a show's page (dev only, spec 013): the same modal as a band's. Choose the cover and
// the backdrop from the episodes' images or the show's own, upload one, or pick one on TMDb (only the
// show's TMDb id is sent).

import { revalidatePath } from "next/cache"
import type { BandArtOption } from "@/actions/band-art"
import { backdropQuality, byGrade } from "@/lib/artwork/backdrop-grade"
import { getArtwork } from "@/lib/artwork/repo"
import { getDb } from "@/lib/db/connection"
import { getSettings } from "@/lib/db/settings"
import { stmt } from "@/lib/db/statements"
import { EDITING_ENABLED } from "@/lib/edit-mode"
import { getImage } from "@/lib/online/http"
import { isArtworkHost, tmdbImages, type OnlineImage } from "@/lib/online/providers"
import { err, ok, type Result } from "@/lib/result"
import { addShowArt, chooseShowArt, removeShowArt, showArtOptions, showArtPicks, SHOW_USES, type ShowUse } from "@/lib/shows/art"
import { getShow } from "@/lib/shows/repo"
import { showView } from "@/lib/shows/view"
import { MAX_IMAGE_BYTES } from "@/lib/upload-limits"

export type ShowOnlineNote = "tmdbNoKey" | "tmdbNoShow" | "tmdbFailed"

function refresh() {
  revalidatePath("/", "layout")
}

export async function listShowArtwork(showId: string): Promise<Result<{ photo: BandArtOption[]; backdrop: BandArtOption[]; online: boolean }>> {
  if (!EDITING_ENABLED) return err("readOnly")
  const db = getDb()
  const view = showView(db, showId)
  if (!view) return err("showNotFound")
  const picks = showArtPicks(db, showId)
  const label = new Map(view.episodes.map((e) => [e.concertId, [`S${e.season} · E${e.episode}`, e.name].filter(Boolean).join(" ")]))
  const inUse: Record<ShowUse, string | null> = { photo: picks.photo, backdrop: view.backdrop?.id ?? null }
  const options = (use: ShowUse): BandArtOption[] =>
    showArtOptions(db, showId, use)
      .map((o) => {
        const row = use === "backdrop" ? getArtwork(db, o.view.id) : undefined
        return {
          ...o.view,
          from: o.from === "show" ? ("band" as const) : ("concert" as const),
          concertLabel: o.concertId ? (label.get(o.concertId) ?? null) : null,
          inUse: o.view.id === inUse[use],
          chosen: o.view.id === picks[use],
          removable: o.from === "show",
          backdrop: row ? backdropQuality(row) : undefined,
          sourceUrl: o.origin === "online" ? o.sourceRef : null,
        }
      })
      .sort((a, b) => (a.backdrop && b.backdrop ? byGrade(a.backdrop, b.backdrop) : 0))
  return ok({ photo: options("photo"), backdrop: options("backdrop"), online: getSettings(db).online_artwork })
}

/** Picks (or, with null, goes back to the automatic) cover or backdrop. */
export async function chooseShowArtwork(input: { showId: string; use: ShowUse; artworkId: string | null }): Promise<Result> {
  if (!EDITING_ENABLED) return err("readOnly")
  if (!SHOW_USES.includes(input.use)) return err("invalidArtwork")
  if (!chooseShowArt(getDb(), input.showId, input.use, input.artworkId)) return err("invalidArtwork")
  refresh()
  return ok()
}

/** Your own image (form: `showId`, `file`, one `use` per place), fitted per use and put in use. */
export async function uploadShowArtwork(formData: FormData): Promise<Result> {
  if (!EDITING_ENABLED) return err("readOnly")
  const showId = String(formData.get("showId") ?? "")
  const file = formData.get("file")
  if (!(file instanceof File) || file.size === 0) return err("noFile")
  if (file.size > MAX_IMAGE_BYTES || !file.type.startsWith("image/")) return err("invalidImage")
  const uses = SHOW_USES.filter((u) => formData.getAll("use").includes(u))
  if (uses.length === 0) return err("noArtworkRole")
  const db = getDb()
  if (!getShow(db, showId)) return err("showNotFound")
  const bytes = new Uint8Array(await file.arrayBuffer())
  try {
    for (const use of uses) await addShowArt(db, showId, use, bytes, "manual", `upload:${crypto.randomUUID().slice(0, 8)}:${file.name.slice(0, 200)}`)
  } catch {
    return err("invalidImage")
  }
  refresh()
  return ok()
}

export async function removeShowArtwork(input: { showId: string; artworkId: string }): Promise<Result> {
  if (!EDITING_ENABLED) return err("readOnly")
  if (!(await removeShowArt(getDb(), input.showId, input.artworkId))) return err("invalidArtwork")
  refresh()
  return ok()
}

/** The show's posters and backgrounds on TMDb, looked up only when you ask (only its TMDb TV id is sent). */
export async function onlineShowImages(showId: string): Promise<Result<{ photo: OnlineImage[]; backdrop: OnlineImage[]; notes: ShowOnlineNote[] }>> {
  if (!EDITING_ENABLED) return err("readOnly")
  const db = getDb()
  const settings = getSettings(db)
  if (!settings.online_artwork) return err("onlineOff")
  if (!settings.tmdb_api_key) return ok({ photo: [], backdrop: [], notes: ["tmdbNoKey"] })
  const show = getShow(db, showId)
  if (!show?.tmdbId) return ok({ photo: [], backdrop: [], notes: ["tmdbNoShow"] })
  const found = await tmdbImages(settings.tmdb_api_key, show.tmdbId, "tv")
  if (!found) return ok({ photo: [], backdrop: [], notes: ["tmdbFailed"] })
  return ok({ photo: found.posters, backdrop: found.backdrops, notes: [] })
}

/** Saves a TMDb image as the show's cover or backdrop and puts it in use. */
export async function pickOnlineShowImage(input: { showId: string; use: ShowUse; url: string }): Promise<Result> {
  if (!EDITING_ENABLED) return err("readOnly")
  if (!SHOW_USES.includes(input.use) || !isArtworkHost(input.url)) return err("invalidImageUrl")
  const db = getDb()
  if (!getSettings(db).online_artwork) return err("onlineOff")
  if (!stmt(db, "SELECT 1 FROM show WHERE id = ?").get(input.showId)) return err("showNotFound")
  const bytes = await getImage(input.url)
  if (!bytes) return err("invalidImage")
  try {
    await addShowArt(db, input.showId, input.use, bytes, "online", input.url)
  } catch {
    return err("invalidImage")
  }
  refresh()
  return ok()
}
