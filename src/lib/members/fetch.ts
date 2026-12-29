// Fetches one band's members and their photos (spec 017 research M8, M14): MusicBrainz for who and when,
// one Wikidata query for their portraits, Commons for the images. Only MusicBrainz / Wikidata ids and
// Commons file names leave the machine (FR-003).

import { nowIso, type Db } from "../db/connection.ts"
import { stmt } from "../db/statements.ts"
import { processImage } from "../artwork/process.ts"
import { getImage } from "../online/http.ts"
import { isArtworkHost, musicbrainzMembers, wikidataPortraits, wikipediaLeadImages } from "../online/providers.ts"
import { commonsThumbUrl, downloadFile, fileNamesMember, WIKIPEDIA_PREFIX } from "./parse.ts"
import { saveMembers, setMemberPhoto, setPhotoSource, deleteMembers, membersFor, missingPhotos, wikipediaCandidates, type IncomingMember } from "./store.ts"

/** Most photos downloaded for one band (orchestras, collectives); rows show 12 (FR-010). */
export const MAX_PHOTOS = 40

export type MembersResult = "saved" | "none" | "failed"

/**
 * Fetches and stores a band's members. `replace` (re-identify) drops the old ones first; `refreshPhotos`
 * downloads every photo again. A failed MusicBrainz lookup leaves the band due (members_checked_at NULL).
 */
export async function fetchMembers(
  db: Db,
  artistKey: string,
  mbid: string,
  options: { replace?: boolean; refreshPhotos?: boolean; askWikipediaAgain?: boolean } = {},
): Promise<MembersResult> {
  // MusicBrainz sometimes answers 503 when busy: one more try after a pause.
  const found = (await musicbrainzMembers(mbid)) ?? (await new Promise((r) => setTimeout(r, 3000)).then(() => musicbrainzMembers(mbid)))
  if (!found) return "failed"
  const checked = () => stmt(db, "UPDATE artist_lookup SET members_checked_at = ? WHERE artist_key = ?").run(nowIso(), artistKey)
  if (found.person || found.members.length === 0) {
    await deleteMembers(db, artistKey)
    checked()
    return "none"
  }
  const portraits = (await wikidataPortraits(found.members.map((m) => m.musicbrainzId))) ?? new Map()
  const incoming: IncomingMember[] = found.members.map((m) => ({
    ...m,
    wikidataId: portraits.get(m.musicbrainzId)?.wikidataId ?? null,
    photoSource: portraits.get(m.musicbrainzId)?.file ?? null,
  }))
  const wanted = await saveMembers(db, artistKey, incoming, options)
  await downloadPhotos(db, wanted)
  await wikipediaPhotos(db, artistKey, options.askWikipediaAgain)
  checked()
  return "saved"
}

/** Downloads members' portraits; a failed one keeps its Commons file name, so the next fetch tries again. */
async function downloadPhotos(db: Db, wanted: { id: string; photoSource: string }[]): Promise<number> {
  let saved = 0
  for (const { id, photoSource } of wanted.slice(0, MAX_PHOTOS)) {
    const file = downloadFile(photoSource)
    if (!file) continue
    const url = commonsThumbUrl(file)
    if (!isArtworkHost(url)) continue
    const bytes = await getImage(url)
    if (!bytes) continue // initials until a later fetch gets it (spec edge case)
    try {
      setMemberPhoto(db, id, await processImage(bytes, "portrait", id), photoSource)
      saved++
    } catch {
      // Not a readable image: the member keeps no photo.
    }
  }
  return saved
}

/**
 * Members with a Wikidata item but no image there: their Wikipedia article's free lead photo, when its
 * file name carries the member's name (research M15). Members Wikipedia has none for are marked, so
 * only `again` ("Update photos") asks for them once more. Returns the photos added.
 */
async function wikipediaPhotos(db: Db, artistKey: string, again = false): Promise<number> {
  const candidates = wikipediaCandidates(db, artistKey, again).slice(0, MAX_PHOTOS)
  if (candidates.length === 0) return 0
  const images = await wikipediaLeadImages(candidates.map((c) => c.wikidataId))
  if (!images) return 0 // failed: asked again next time
  const wanted: { id: string; photoSource: string }[] = []
  for (const c of candidates) {
    const file = images.get(c.wikidataId)
    const source = file && fileNamesMember(c.name, file) ? `${WIKIPEDIA_PREFIX}${file}` : WIKIPEDIA_PREFIX
    setPhotoSource(db, c.id, source)
    if (source !== WIKIPEDIA_PREFIX) wanted.push({ id: c.id, photoSource: source })
  }
  return downloadPhotos(db, wanted)
}

/** Tries a band's missing portraits again (no MusicBrainz call): ones that failed or were throttled before, and Wikipedia's. */
export async function retryMissingPhotos(db: Db, artistKey: string): Promise<number> {
  return (await downloadPhotos(db, missingPhotos(db, artistKey))) + (await wikipediaPhotos(db, artistKey))
}

export type PhotoUpdate = { result: MembersResult; members: number; withPhoto: number; added: number }

/**
 * "Update photos" on a band page (M16): the members again from MusicBrainz, every missing portrait tried
 * again, and Wikipedia asked once more. The owner's own photos and removals stay.
 */
export async function updateBandPhotos(db: Db, artistKey: string, mbid: string): Promise<PhotoUpdate> {
  const before = membersFor(db, artistKey).filter((m) => m.photo).length
  const result = await fetchMembers(db, artistKey, mbid, { askWikipediaAgain: true })
  if (result === "saved") await downloadPhotos(db, missingPhotos(db, artistKey))
  const after = membersFor(db, artistKey)
  const withPhoto = after.filter((m) => m.photo).length
  return { result, members: after.length, withPhoto, added: Math.max(0, withPhoto - before) }
}
