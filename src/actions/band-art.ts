"use server"

// "Band images" on a band page (dev only): choose the band card photo (catalog band card, Bands list,
// About) and the band page backdrop from the band's own images or any of its concerts' images, or
// upload one image for both.

import { randomUUID } from "node:crypto"
import { revalidatePath } from "next/cache"
import { backdropQuality, byGrade, type BackdropQuality } from "@/lib/artwork/backdrop-grade"
import { processImage, removeCached, saveOriginal } from "@/lib/artwork/process"
import { artistArtFor, onlyCached, toView, upsertArtistArtwork, type ArtworkRow, type ArtworkView } from "@/lib/artwork/repo"
import { getDb, nowIso, type Db } from "@/lib/db/connection"
import { effective, effectiveTitle, type ConcertRow } from "@/lib/db/concerts"
import { stmt } from "@/lib/db/statements"
import { stripArtistPrefix } from "@/lib/slug"
import { EDITING_ENABLED } from "@/lib/edit-mode"
import { err, ok, type Result } from "@/lib/result"
import { MAX_IMAGE_BYTES } from "@/lib/upload-limits"

type Use = "photo" | "backdrop"
const USES: readonly Use[] = ["photo", "backdrop"]
const COLUMN: Record<Use, string> = { photo: "photo_artwork_id", backdrop: "backdrop_artwork_id" }
/** Which image role each use draws from: a card photo from posters/photos, a backdrop from backdrops. */
const ROLE: Record<Use, "poster" | "backdrop"> = { photo: "poster", backdrop: "backdrop" }

export type BandArtOption = ArtworkView & {
  /** "band" = the band's own image; otherwise the concert it belongs to. */
  from: "band" | "concert"
  concertLabel: string | null
  inUse: boolean
  chosen: boolean
  removable: boolean
  /** Backdrops only: grade and size (spec 009). */
  backdrop?: BackdropQuality
}

function refresh() {
  revalidatePath("/", "layout")
}

/** Makes sure the band has a lookup row to hold the picks (created empty, filled by a later fetch). */
function ensureLookup(db: Db, artistKey: string): boolean {
  const name = (stmt(db, "SELECT MIN(COALESCE(artist_override, scanned_artist)) AS name FROM concert WHERE artist_key = ?").get(artistKey) as { name: string | null }).name
  if (!name) return false
  stmt(
    db,
    `INSERT INTO artist_lookup (artist_key, id, display_name, state, query, pinned) VALUES (?, ?, ?, 'none', ?, 0)
     ON CONFLICT (artist_key) DO NOTHING`,
  ).run(artistKey, randomUUID(), name, name)
  return true
}

export async function listBandArtwork(artistKey: string): Promise<Result<{ photo: BandArtOption[]; backdrop: BandArtOption[] }>> {
  if (!EDITING_ENABLED) return err("readOnly")
  const db = getDb()
  const concerts = stmt(db, "SELECT * FROM concert WHERE artist_key = ?").all(artistKey) as ConcertRow[]
  if (concerts.length === 0) return err("bandNotFound")
  const current = artistArtFor(db, [artistKey]).get(artistKey)
  const picks = stmt(db, "SELECT photo_artwork_id, backdrop_artwork_id FROM artist_lookup WHERE artist_key = ?").get(artistKey) as
    | { photo_artwork_id: string | null; backdrop_artwork_id: string | null }
    | undefined
  const labelOf = new Map(concerts.map((c) => {
    const e = effective(c)
    return [c.id, [stripArtistPrefix(effectiveTitle(c), e.artist) ?? e.venue, e.date?.slice(0, 4)].filter(Boolean).join(" · ") || e.artist || ""] as const
  }))
  const rows = stmt(
    db,
    `SELECT * FROM artwork WHERE role IN ('poster', 'backdrop') AND (artist_key = ? OR concert_id IN (SELECT id FROM concert WHERE artist_key = ?))
     ORDER BY artist_key IS NULL, CASE origin WHEN 'manual' THEN 0 WHEN 'online' THEN 1 WHEN 'folder' THEN 2 WHEN 'embedded' THEN 3 ELSE 4 END, rank`,
  ).all(artistKey, artistKey) as ArtworkRow[]

  const options = (use: Use): BandArtOption[] =>
    rows
      .filter((r) => r.role === ROLE[use])
      .map((r) => ({ row: r, view: onlyCached(toView(r)) }))
      .filter((x): x is { row: ArtworkRow; view: ArtworkView } => x.view !== null)
      .map(({ row, view }) => ({
        ...view,
        from: row.concert_id ? ("concert" as const) : ("band" as const),
        concertLabel: row.concert_id ? (labelOf.get(row.concert_id) ?? null) : null,
        inUse: row.id === (use === "photo" ? current?.photo?.id : current?.backdrop?.id),
        chosen: row.id === (use === "photo" ? picks?.photo_artwork_id : picks?.backdrop_artwork_id),
        removable: row.origin === "manual" && row.artist_key !== null,
        backdrop: use === "backdrop" ? backdropQuality(row) : undefined,
      }))
      .sort((a, b) => (a.backdrop && b.backdrop ? byGrade(a.backdrop, b.backdrop) : 0))
  return ok({ photo: options("photo"), backdrop: options("backdrop") })
}

/** Picks (or, with null, clears) the band card photo or page backdrop. */
export async function chooseBandArtwork(input: { artistKey: string; use: Use; artworkId: string | null }): Promise<Result> {
  if (!EDITING_ENABLED) return err("readOnly")
  if (!USES.includes(input.use)) return err("invalidArtwork")
  const db = getDb()
  if (input.artworkId) {
    const row = stmt(db, "SELECT a.role FROM artwork a LEFT JOIN concert c ON c.id = a.concert_id WHERE a.id = ? AND (a.artist_key = ? OR c.artist_key = ?)").get(
      input.artworkId,
      input.artistKey,
      input.artistKey,
    ) as { role: string } | undefined
    if (!row || row.role !== ROLE[input.use]) return err("invalidArtwork")
  }
  if (!ensureLookup(db, input.artistKey)) return err("bandNotFound")
  stmt(db, `UPDATE artist_lookup SET ${COLUMN[input.use]} = ? WHERE artist_key = ?`).run(input.artworkId, input.artistKey)
  refresh()
  return ok()
}

/** Your own band image (form: `artistKey`, `file`, one `use` per place), cropped/fitted per use and put in use. */
export async function uploadBandArtwork(formData: FormData): Promise<Result> {
  if (!EDITING_ENABLED) return err("readOnly")
  const artistKey = String(formData.get("artistKey") ?? "")
  const file = formData.get("file")
  if (!(file instanceof File) || file.size === 0) return err("noFile")
  if (file.size > MAX_IMAGE_BYTES || !file.type.startsWith("image/")) return err("invalidImage")
  const uses = USES.filter((u) => formData.getAll("use").includes(u))
  if (uses.length === 0) return err("noArtworkRole")
  const db = getDb()
  if (!ensureLookup(db, artistKey)) return err("bandNotFound")
  const bytes = new Uint8Array(await file.arrayBuffer())
  try {
    for (const use of uses) {
      const id = randomUUID()
      const old = stmt(db, "SELECT cache_key FROM artwork WHERE artist_key = ? AND origin = 'manual' AND role = ?").get(artistKey, ROLE[use]) as { cache_key: string } | undefined
      const processed = await processImage(bytes, ROLE[use], id)
      await saveOriginal(id, bytes)
      upsertArtistArtwork(db, { artistKey, origin: "manual", role: ROLE[use], sourceRef: `upload:${nowIso()}:${file.name.slice(0, 200)}`, id }, processed)
      if (old) await removeCached(old.cache_key)
      stmt(db, `UPDATE artist_lookup SET ${COLUMN[use]} = ? WHERE artist_key = ?`).run(id, artistKey)
    }
  } catch {
    return err("invalidImage")
  }
  refresh()
  return ok()
}

/** Removes one of your own band images (and the pick, if it was picked). */
export async function removeBandArtwork(input: { artistKey: string; artworkId: string }): Promise<Result> {
  if (!EDITING_ENABLED) return err("readOnly")
  const db = getDb()
  const row = stmt(db, "SELECT cache_key FROM artwork WHERE id = ? AND artist_key = ? AND origin = 'manual'").get(input.artworkId, input.artistKey) as { cache_key: string } | undefined
  if (!row) return err("invalidArtwork")
  stmt(db, "DELETE FROM artwork WHERE id = ?").run(input.artworkId)
  stmt(db, "UPDATE artist_lookup SET photo_artwork_id = NULLIF(photo_artwork_id, ?), backdrop_artwork_id = NULLIF(backdrop_artwork_id, ?) WHERE artist_key = ?").run(
    input.artworkId,
    input.artworkId,
    input.artistKey,
  )
  await removeCached(row.cache_key)
  refresh()
  return ok()
}
