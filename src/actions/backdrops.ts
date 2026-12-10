"use server"

// Backdrop fix queue (spec 009, dev only): keep a low-graded backdrop you like, or put the band's good
// backdrop behind several of its concerts at once.

import { revalidatePath } from "next/cache"
import { getDb, transaction } from "@/lib/db/connection"
import { stmt } from "@/lib/db/statements"
import { EDITING_ENABLED } from "@/lib/edit-mode"
import { err, ok, type Result } from "@/lib/result"

function refresh() {
  revalidatePath("/", "layout")
}

/** "Keep this one" (or undo it): the image counts as good and leaves the queue. */
export async function keepBackdrop(input: { artworkId: string; kept: boolean }): Promise<Result> {
  if (!EDITING_ENABLED) return err("readOnly")
  const changed = stmt(getDb(), "UPDATE artwork SET kept_backdrop = ? WHERE id = ? AND role IN ('poster', 'backdrop')").run(input.kept ? 1 : 0, input.artworkId)
  if (changed.changes === 0) return err("invalidArtwork")
  refresh()
  return ok()
}

/** Puts one of the band's own backdrops behind the given concerts of that band (their backdrop pick). */
export async function applyBandBackdrop(input: { artistKey: string; artworkId: string; concertIds: string[] }): Promise<Result<{ count: number }>> {
  if (!EDITING_ENABLED) return err("readOnly")
  const db = getDb()
  const art = stmt(db, "SELECT id FROM artwork WHERE id = ? AND artist_key = ? AND role = 'backdrop'").get(input.artworkId, input.artistKey)
  if (!art) return err("invalidArtwork")
  const set = stmt(db, "UPDATE concert SET backdrop_artwork_id = ? WHERE id = ? AND artist_key = ?")
  const count = transaction(db, () => input.concertIds.reduce((n, id) => n + Number(set.run(input.artworkId, id, input.artistKey).changes), 0))
  if (count === 0) return err("bandNotFound")
  refresh()
  return ok({ count })
}
