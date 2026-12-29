// Backdrop quality across the library (spec 009): the grade of every concert's backdrop for Stats, and
// the fix queue (concerts whose backdrop is soft, poor or missing), grouped by band and by the image in use.

import { isAmbientBackdrop } from "../artwork/ambient.ts"
import { gradeArtwork, gradeBackdrop, type BackdropGrade, type BackdropReason, type Graded } from "../artwork/backdrop-grade.ts"
import { chooseArtwork, type ArtworkOrigin, type ArtworkRef, type Role } from "../artwork/choose.ts"
import { versionOf } from "../artwork/repo.ts"
import { effective, effectiveTitle, ensureDerivedUpToDate, type ConcertRow } from "../db/concerts.ts"
import type { Db } from "../db/connection.ts"
import { concertHref, coverSearchQuery, stripArtistPrefix } from "../slug.ts"

type ArtRow = ArtworkRef & {
  width: number
  height: number
  fit: "crop" | "fill" | null
  placeholder: string
  backdrop_check: string | null
  kept_backdrop: number
}

export type BackdropConcert = { id: string; label: string; href: string; artist: string; show: string | null; year: string | null; coverQuery: string }

/** One image in use as a backdrop (or none), with the concerts that show it. Good ones too, for the "Good" filter. */
export type BackdropItem = {
  key: string
  artwork: { id: string; version: string; placeholder: string; width: number; height: number; role: Role; origin: ArtworkOrigin } | null
  /** Who owns the image: the band (shared by its concerts) or one concert. */
  owner: "band" | "concert" | null
  /** Kept images count as good. */
  grade: BackdropGrade
  /** The owner kept it although it's graded lower ("Keep this one"); `reasons` still says why. */
  kept: boolean
  reasons: BackdropReason[]
  concerts: BackdropConcert[]
}

export type BackdropBand = {
  artistKey: string | null
  name: string
  slug: string | null
  items: BackdropItem[]
  /** The band's best good backdrop of its own, offered for all the concerts listed. */
  bandBackdrop: { id: string; version: string } | null
  /** Concerts not graded good that would change to `bandBackdrop`. */
  retarget: string[]
  /** Concerts per grade in this band. */
  counts: Record<BackdropGrade, number>
}

export type BackdropReport = {
  total: number
  counts: Record<BackdropGrade, number>
  /** Backdrops the owner kept although graded soft or poor (counted as good). */
  kept: number
  /** Concerts whose backdrop the TV screensaver can use (`isAmbientBackdrop`). */
  ambient: number
  /** Concerts in the fix queue. */
  toFix: number
  bands: BackdropBand[]
  /** Images in use as backdrops (to measure). */
  inUse: string[]
}

const SEVERITY: Record<BackdropGrade, number> = { none: 0, poor: 1, soft: 2, good: 3 }

const graded = (row: ArtRow | null) => (row ? gradeArtwork(row) : gradeBackdrop(null))

/** Each concert's backdrop as pages show it (`chooseArtwork`), with its grade (spec 009). */
export type ResolvedBackdrop = { concert: ConcertRow; row: ArtRow | null; graded: Graded }

/** Resolves and grades every concert's backdrop in two queries (no N+1). */
export function resolvedBackdrops(db: Db): { list: ResolvedBackdrop[]; byArtist: Map<string, ArtRow[]> } {
  ensureDerivedUpToDate(db)
  const concerts = db.prepare("SELECT * FROM concert WHERE content_type IS NOT 'home' ORDER BY id").all() as unknown as ConcertRow[]
  const art = db
    .prepare("SELECT id, concert_id, artist_key, origin, role, rank, width, height, fit, placeholder, backdrop_check, kept_backdrop FROM artwork WHERE role IN ('poster', 'backdrop')")
    .all() as unknown as ArtRow[]
  const byConcert = new Map<string, ArtRow[]>()
  const byArtist = new Map<string, ArtRow[]>()
  for (const a of art) {
    if (a.concert_id) byConcert.set(a.concert_id, [...(byConcert.get(a.concert_id) ?? []), a])
    if (a.artist_key) byArtist.set(a.artist_key, [...(byArtist.get(a.artist_key) ?? []), a])
  }
  const byId = new Map(art.map((a) => [a.id, a]))
  const list = concerts.map((concert) => {
    const rows = [...(byConcert.get(concert.id) ?? []), ...(concert.artist_key ? (byArtist.get(concert.artist_key) ?? []) : [])]
    const ref = chooseArtwork(rows, "backdrop", concert.backdrop_artwork_id, concert.id, concert.artist_key)
    const row = ref ? (byId.get(ref.id) ?? null) : null
    return { concert, row, graded: graded(row) }
  })
  return { list, byArtist }
}

export function backdropReport(db: Db, bandNames: Map<string, { name: string; slug: string }> = new Map()): BackdropReport {
  const { list: resolved, byArtist } = resolvedBackdrops(db)

  const counts: Record<BackdropGrade, number> = { good: 0, soft: 0, poor: 0, none: 0 }
  let kept = 0
  let ambient = 0
  const inUse = new Set<string>()
  const items = new Map<string, BackdropItem & { artistKey: string | null }>()

  for (const { concert: c, row, graded: g } of resolved) {
    if (row) inUse.add(row.id)
    if (row && isAmbientBackdrop(row)) ambient++
    const isKept = g.grade !== "good" && row?.kept_backdrop === 1
    const grade = isKept ? "good" : g.grade
    counts[grade]++
    if (isKept) kept++

    const e = effective(c)
    const title = effectiveTitle(c)
    const show = stripArtistPrefix(title, e.artist) ?? e.venue ?? null
    const year = e.date?.slice(0, 4) ?? null
    const label = [show, year].filter(Boolean).join(" · ") || e.artist || ""
    const concert = {
      id: c.id,
      label,
      href: concertHref({ id: c.id, artist: e.artist, title, venue: e.venue, date: e.date }),
      artist: e.artist ?? "",
      show,
      year,
      coverQuery: coverSearchQuery(e.artist, c.title, e.venue, Boolean(c.venue_override)),
    }
    const key = row ? row.id : `none:${c.id}`
    const existing = items.get(key)
    if (existing) {
      existing.concerts.push(concert)
      continue
    }
    items.set(key, {
      key,
      artistKey: c.artist_key,
      artwork: row ? { id: row.id, version: versionOf(row.placeholder), placeholder: row.placeholder, width: row.width, height: row.height, role: row.role, origin: row.origin } : null,
      owner: row ? (row.artist_key ? "band" : "concert") : null,
      grade,
      kept: isKept,
      reasons: g.reasons,
      concerts: [concert],
    })
  }

  // Group by band; the band with the most concerts to fix first.
  const bands = new Map<string, BackdropBand>()
  for (const { artistKey, ...item } of items.values()) {
    const k = artistKey ?? ""
    const band = bands.get(k) ?? {
      artistKey,
      name: (artistKey && bandNames.get(artistKey)?.name) || "",
      slug: (artistKey && bandNames.get(artistKey)?.slug) || null,
      items: [],
      bandBackdrop: null,
      retarget: [],
      counts: { good: 0, soft: 0, poor: 0, none: 0 },
    }
    band.items.push(item)
    band.counts[item.grade] += item.concerts.length
    bands.set(k, band)
  }
  for (const band of bands.values()) {
    band.items.sort((a, b) => SEVERITY[a.grade] - SEVERITY[b.grade] || b.concerts.length - a.concerts.length || a.key.localeCompare(b.key))
    // The band's own good backdrop: yours first, then online by rank.
    const own = (band.artistKey ? (byArtist.get(band.artistKey) ?? []) : [])
      .filter((a) => a.role === "backdrop" && graded(a).grade === "good")
      .sort((a, b) => (a.origin === "manual" ? 0 : 1) - (b.origin === "manual" ? 0 : 1) || a.rank - b.rank)[0]
    if (own) {
      band.bandBackdrop = { id: own.id, version: versionOf(own.placeholder) }
      band.retarget = band.items.filter((i) => i.grade !== "good" && i.artwork?.id !== own.id).flatMap((i) => i.concerts.map((c) => c.id))
    }
  }
  // Most concerts to fix first, then by name.
  const list = [...bands.values()].sort((a, b) => count(b) - count(a) || a.name.localeCompare(b.name))
  const toFix = counts.soft + counts.poor + counts.none
  return { total: resolved.length, counts, kept, ambient, toFix, bands: list, inUse: [...inUse] }
}

const count = (b: BackdropBand) => b.counts.soft + b.counts.poor + b.counts.none
