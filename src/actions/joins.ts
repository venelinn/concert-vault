"use server"

// Join concerts into one (FR-024b): a show's "Part 2" or second disc that the scanner sees as a concert
// of its own. Dev only, like every other fix. Files and folders on disk are never moved.

import { revalidatePath } from "next/cache"
import { effective, effectiveTitle, getConcert } from "@/lib/db/concerts"
import { getDb, transaction } from "@/lib/db/connection"
import { joinCandidates, joinConcert, joinedMembers, splitJoin, type JoinRole } from "@/lib/db/joins"
import { getSource, isOnline } from "@/lib/db/sources"
import { EDITING_ENABLED } from "@/lib/edit-mode"
import { candidateFor, refreshConcert } from "@/lib/fix/local"
import { concertSlug } from "@/lib/slug"
import { err, ok, type Result } from "@/lib/result"
import { syncCandidate } from "@/lib/scan/runner"

function canonicalHref(id: string): string | null {
  const c = getConcert(getDb(), id)
  if (!c) return null
  const e = effective(c)
  return `/concerts/${concertSlug({ id: c.id, artist: e.artist, title: effectiveTitle(c), venue: e.venue, date: e.date })}`
}

export async function joinConcerts(input: { concertId: string; memberId: string; role: JoinRole }): Promise<Result<{ href: string | null }>> {
  if (!EDITING_ENABLED) return err("readOnly")
  if (input.role !== "part" && input.role !== "extra") return err("invalidRequest")
  const db = getDb()
  const concert = getConcert(db, input.concertId)
  if (!concert) return err("concertNotFound")
  const source = getSource(db, concert.source_id)
  // The concert is read again from its files right after, so its source has to be reachable.
  if (!source || !(await isOnline(source.path))) return err("sourceOffline")
  const failed = transaction(db, () => joinConcert(db, input.concertId, input.memberId, input.role))
  if (failed) return err(failed === "concertNotFound" ? failed : "joinRefused")
  const refreshed = await refreshConcert(db, input.concertId, syncCandidate)
  revalidatePath("/", "layout")
  if (!refreshed.ok) return err(refreshed.error)
  return ok({ href: canonicalHref(input.concertId) })
}

export async function splitConcert(input: { concertId: string; memberRelPath: string }): Promise<Result<{ memberHref: string | null }>> {
  if (!EDITING_ENABLED) return err("readOnly")
  const db = getDb()
  const concert = getConcert(db, input.concertId)
  if (!concert) return err("concertNotFound")
  const source = getSource(db, concert.source_id)
  if (!source || !(await isOnline(source.path))) return err("sourceOffline")
  const member = transaction(db, () => splitJoin(db, input.concertId, input.memberRelPath))
  if (!member) return err("concertNotFound")
  await refreshConcert(db, input.concertId, syncCandidate)
  // The member comes back as a concert of its own.
  const candidate = await candidateFor(source.path, { rel_path: member.relPath, kind: member.kind } as Parameters<typeof candidateFor>[1])
  if (candidate) await syncCandidate(db, source.id, candidate)
  revalidatePath("/", "layout")
  const back = db.prepare("SELECT id FROM concert WHERE source_id = ? AND rel_path = ?").get(source.id, member.relPath) as { id: string } | undefined
  return ok({ memberHref: back ? canonicalHref(back.id) : null })
}

export type JoinView = {
  members: { relPath: string; role: JoinRole }[]
  candidates: { id: string; relPath: string }[]
}

/** What is joined into this concert, and what else could be (same source and artist). */
export async function listJoins(concertId: string): Promise<Result<JoinView>> {
  if (!EDITING_ENABLED) return err("readOnly")
  const db = getDb()
  return ok({
    members: joinedMembers(db, concertId).map((m) => ({ relPath: m.relPath, role: m.role })),
    candidates: joinCandidates(db, concertId).map((c) => ({ id: c.id, relPath: c.relPath })),
  })
}
