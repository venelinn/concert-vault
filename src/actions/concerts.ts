"use server"

// Concert notes & corrections (FR-020–FR-022, FR-048; contracts/server-interface.md "Concerts").

import { revalidatePath } from "next/cache"
import { CLEARABLE_FIELDS, CORRECTABLE_FIELDS, effective, getConcert, setNotes, setOverrides, type CorrectableField } from "@/lib/db/concerts"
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
  return `/concerts/${concertSlug({ id: c.id, artist: e.artist, title: c.title, venue: e.venue, date: e.date })}`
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
