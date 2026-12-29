"use server"

// "Member photos" on a band page (dev only, spec 017 M16): look the members' photos up online again, add
// your own photo of a member, or take one away (initials). Your uploads and removals stay through fetches.

import { revalidatePath } from "next/cache"
import { processImage, saveOriginal } from "@/lib/artwork/process"
import { getDb } from "@/lib/db/connection"
import { getSettings } from "@/lib/db/settings"
import { stmt } from "@/lib/db/statements"
import { EDITING_ENABLED } from "@/lib/edit-mode"
import { updateBandPhotos } from "@/lib/members/fetch"
import { initialsOf, isCurrent, toneOf, yearsText } from "@/lib/members/lineup"
import { memberById, membersFor, removeMemberPhoto, resetMemberPhoto, setManualPhoto } from "@/lib/members/store"
import type { PhotoOrigin } from "@/lib/members/parse"
import type { ArtworkView } from "@/lib/artwork/repo"
import { err, ok, type Result } from "@/lib/result"
import { MAX_IMAGE_BYTES } from "@/lib/upload-limits"

export type MemberPhotoItem = {
  id: string
  name: string
  roles: string[]
  years: string | null
  current: boolean
  photo: ArtworkView | null
  origin: PhotoOrigin
  initials: string
  tone: number
}

function refresh() {
  revalidatePath("/", "layout")
}

function bandMbid(artistKey: string): string | null {
  const r = stmt(getDb(), "SELECT musicbrainz_id FROM artist_lookup WHERE artist_key = ? AND state = 'matched' AND musicbrainz_id IS NOT NULL").get(artistKey) as
    | { musicbrainz_id: string }
    | undefined
  return r?.musicbrainz_id ?? null
}

/** Every member of the band, current ones first, with where each photo comes from. */
export async function listMemberPhotos(artistKey: string): Promise<Result<{ members: MemberPhotoItem[]; online: boolean; identified: boolean }>> {
  if (!EDITING_ENABLED) return err("readOnly")
  const db = getDb()
  const members = membersFor(db, artistKey).map(
    (m): MemberPhotoItem => ({
      id: m.id,
      name: m.name,
      roles: m.roles,
      years: isCurrent(m) ? null : yearsText(m.spans),
      current: isCurrent(m),
      photo: m.photo,
      origin: m.photoOrigin,
      initials: initialsOf(m.name),
      tone: toneOf(m.name),
    }),
  )
  members.sort((a, b) => Number(b.current) - Number(a.current))
  return ok({ members, online: getSettings(db).online_artwork, identified: bandMbid(artistKey) !== null })
}

/** Looks the members and their photos up again (MusicBrainz, Wikidata, Commons, Wikipedia). */
export async function updateMemberPhotos(artistKey: string): Promise<Result<{ added: number; withPhoto: number; members: number }>> {
  if (!EDITING_ENABLED) return err("readOnly")
  const db = getDb()
  if (!getSettings(db).online_artwork) return err("onlineOff")
  const mbid = bandMbid(artistKey)
  if (!mbid) return err("bandNotIdentified")
  const r = await updateBandPhotos(db, artistKey, mbid)
  if (r.result === "failed") return err("membersLookupFailed")
  refresh()
  return ok({ added: r.added, withPhoto: r.withPhoto, members: r.members })
}

/** Your own photo of a member (square, faces kept: the portrait crop). */
export async function uploadMemberPhoto(formData: FormData): Promise<Result> {
  if (!EDITING_ENABLED) return err("readOnly")
  const file = formData.get("file")
  if (!(file instanceof File) || file.size === 0) return err("noFile")
  if (file.size > MAX_IMAGE_BYTES || !file.type.startsWith("image/")) return err("invalidImage")
  const db = getDb()
  const member = memberById(db, String(formData.get("memberId") ?? ""))
  if (!member) return err("memberNotFound")
  const bytes = new Uint8Array(await file.arrayBuffer())
  try {
    const processed = await processImage(bytes, "portrait", member.id)
    await saveOriginal(member.id, bytes)
    setManualPhoto(db, member.id, processed)
  } catch {
    return err("invalidImage")
  }
  refresh()
  return ok()
}

/** Takes a member's photo away: initials, and fetches leave it so. */
export async function removeMemberPhotoAction(memberId: string): Promise<Result> {
  if (!EDITING_ENABLED) return err("readOnly")
  const db = getDb()
  if (!memberById(db, memberId)) return err("memberNotFound")
  await removeMemberPhoto(db, memberId)
  refresh()
  return ok()
}

/** Undoes your upload or removal: the member's online photo is looked up again by the next update. */
export async function resetMemberPhotoAction(memberId: string): Promise<Result> {
  if (!EDITING_ENABLED) return err("readOnly")
  const db = getDb()
  const member = memberById(db, memberId)
  if (!member) return err("memberNotFound")
  await resetMemberPhoto(db, memberId)
  refresh()
  return ok()
}
