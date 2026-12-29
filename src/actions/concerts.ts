"use server"

// Concert notes & corrections (FR-020–FR-022, FR-048; contracts/server-interface.md "Concerts").

import { revalidatePath } from "next/cache"
import { CLEARABLE_FIELDS, CORRECTABLE_FIELDS, effective, effectiveTitle, getConcert, setNotes, setContentType, isContentType, setOverrides, setPerformers, type ContentType, type CorrectableField } from "@/lib/db/concerts"
import { VARIOUS_ARTISTS, isVarious } from "@/lib/various"
import { getDb, nowIso, transaction } from "@/lib/db/connection"
import { stmt } from "@/lib/db/statements"
import { isValidConcertDate } from "@/lib/parse/date"
import { EDITING_ENABLED } from "@/lib/edit-mode"
import { err, ok, type Result } from "@/lib/result"
import { concertSlug } from "@/lib/slug"

const MAX_NOTES = 100_000

function canonicalHref(id: string): string | null {
  const c = getConcert(getDb(), id)
  if (!c) return null
  const e = effective(c)
  return `/concerts/${concertSlug({ id: c.id, artist: e.artist, title: effectiveTitle(c), venue: e.venue, date: e.date })}`
}

/** Autosaved notes (FR-020). */
export async function saveNotes(input: { id: string; notes: string }): Promise<Result<{ savedAt: string }>> {
  if (!EDITING_ENABLED) return err("readOnly")
  const db = getDb()
  if (!getConcert(db, input.id)) return err("concertNotFound")
  if (input.notes.length > MAX_NOTES) return err("notesTooLong")
  const savedAt = nowIso()
  setNotes(db, input.id, input.notes, savedAt)
  return ok({ savedAt })
}

/** Sets or reverts one corrected field (FR-021). Empty/null reverts to the scanned value. */
/** Saves a correction; `null` (or blank) reverts to the scanned value, `clear` saves the field empty. */
export async function saveCorrection(input: { id: string; field: CorrectableField; value: string | null; clear?: boolean }): Promise<Result<{ href: string | null }>> {
  if (!EDITING_ENABLED) return err("readOnly")
  const db = getDb()
  if (!getConcert(db, input.id)) return err("concertNotFound")
  if (!CORRECTABLE_FIELDS.includes(input.field)) return err("invalidField")
  if (input.clear && !CLEARABLE_FIELDS.includes(input.field)) return err("invalidField")
  const value = input.clear ? "" : input.value?.trim() || null
  if (value && value.length > 200) return err("valueTooLong")
  if (input.field === "date" && value && !isValidConcertDate(value)) return err("invalidDate")
  setOverrides(db, input.id, { [input.field]: value })
  revalidatePath("/", "layout")
  return ok({ href: canonicalHref(input.id) })
}

/** Accepts reviewed suggestions (Stats → Suggestions): each one saved as an ordinary correction. */
export async function applySuggestions(input: { id: string; field: "artist" | "type" | "date" | "venue" | "city"; value: string }[]): Promise<Result<{ applied: number }>> {
  if (!EDITING_ENABLED) return err("readOnly")
  const db = getDb()
  for (const s of input) {
    if (!["artist", "type", "date", "venue", "city"].includes(s.field)) return err("invalidField")
    if (s.field === "type" && s.value !== "film" && s.value !== "clip") return err("invalidField")
    const value = s.value.trim()
    if (!value || value.length > 200) return err("valueTooLong")
    if (s.field === "date" && !isValidConcertDate(value)) return err("invalidDate")
    if (!getConcert(db, s.id)) return err("concertNotFound")
  }
  transaction(db, () => {
    for (const s of input) {
      if (s.field === "type") setContentType(db, s.id, s.value === "clip" ? "clip" : "film")
      else if (s.field === "artist" && isVarious(s.value)) markAsEvent(db, s.id)
      else setOverrides(db, s.id, { [s.field]: s.value.trim() })
    }
  })
  revalidatePath("/", "layout")
  return ok({ applied: input.length })
}

/** Makes a concert a multi-artist event: the artist becomes "Various Artists" and, when the concert
 *  has no title or show yet, the old artist text (usually the event's name) becomes the show. */
function markAsEvent(db: ReturnType<typeof getDb>, id: string): void {
  const concert = getConcert(db, id)
  if (!concert) return
  const e = effective(concert)
  if (isVarious(e.artist)) return
  setOverrides(db, id, { artist: VARIOUS_ARTISTS, ...(!concert.title && !e.venue && e.artist ? { venue: e.artist } : {}) })
}

/** Turns "multi-artist event" on or off (Details). Off goes back to the scanned artist. */
export async function setMultiArtist(input: { id: string; on: boolean }): Promise<Result<{ href: string | null }>> {
  if (!EDITING_ENABLED) return err("readOnly")
  const db = getDb()
  const concert = getConcert(db, input.id)
  if (!concert) return err("concertNotFound")
  if (input.on) markAsEvent(db, input.id)
  else {
    // Back to a single band: the show we filled in becomes the artist again when nothing else was set.
    const e = effective(concert)
    const back = concert.scanned_artist && !isVarious(concert.scanned_artist) ? null : (e.venue ?? null)
    setOverrides(db, input.id, { artist: back })
    setPerformers(db, input.id, [])
  }
  revalidatePath("/", "layout")
  return ok({ href: canonicalHref(input.id) })
}

/** Concert recording, documentary / movie or clip (Details → Type). */
export async function setConcertType(input: { id: string; type: ContentType }): Promise<Result> {
  if (!EDITING_ENABLED) return err("readOnly")
  const db = getDb()
  if (!getConcert(db, input.id)) return err("concertNotFound")
  if (!isContentType(input.type)) return err("invalidField")
  setContentType(db, input.id, input.type)
  revalidatePath("/", "layout")
  return ok()
}

/** Saves who played at a multi-artist event. */
export async function savePerformers(input: { id: string; performers: string[] }): Promise<Result> {
  if (!EDITING_ENABLED) return err("readOnly")
  const db = getDb()
  if (!getConcert(db, input.id)) return err("concertNotFound")
  if (!Array.isArray(input.performers) || input.performers.length > 60 || input.performers.some((p) => typeof p !== "string" || p.length > 120)) return err("valueTooLong")
  setPerformers(db, input.id, input.performers)
  revalidatePath("/", "layout")
  return ok()
}

/** Removes every concert whose files are missing from disk (after a sync), in one go. Files are never touched. */
export async function removeMissingConcerts(): Promise<Result<{ removed: number }>> {
  if (!EDITING_ENABLED) return err("readOnly")
  const db = getDb()
  const removed = transaction(db, () => stmt(db, "DELETE FROM concert WHERE status = 'missing'").run().changes)
  revalidatePath("/", "layout")
  return ok({ removed: Number(removed) })
}

/** Removes all corrections at once (FR-048). */
export async function resetCorrections(input: { id: string }): Promise<Result<{ href: string | null }>> {
  if (!EDITING_ENABLED) return err("readOnly")
  const db = getDb()
  if (!getConcert(db, input.id)) return err("concertNotFound")
  setOverrides(db, input.id, { artist: null, date: null, venue: null, city: null })
  revalidatePath("/", "layout")
  return ok({ href: canonicalHref(input.id) })
}

/** Removes a concert that is missing from disk (FR-022). Concerts still on disk can't be removed. */
export async function removeConcert(input: { id: string }): Promise<Result> {
  if (!EDITING_ENABLED) return err("readOnly")
  const db = getDb()
  const c = getConcert(db, input.id)
  if (!c) return err("concertNotFound")
  if (c.status !== "missing") return err("notMissing")
  transaction(db, () => stmt(db, "DELETE FROM concert WHERE id = ?").run(input.id))
  revalidatePath("/", "layout")
  return ok()
}
