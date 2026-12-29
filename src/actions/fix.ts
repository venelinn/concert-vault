"use server"

// "Fix details & artwork" (FR-044–FR-049, research R15): Kodi-style refresh / identify / choose.

import { MAX_IMAGE_BYTES } from "@/lib/upload-limits"
import { revalidatePath } from "next/cache"
import { backdropQuality, byGrade, type BackdropQuality } from "@/lib/artwork/backdrop-grade"
import { artistLogo, listArtworkFor, onlyCached, resolveConcertArt, toView, type ArtworkView } from "@/lib/artwork/repo"
import { effective, getConcert, setOverrides } from "@/lib/db/concerts"
import { getDb } from "@/lib/db/connection"
import { getSettings } from "@/lib/db/settings"
import { stmt } from "@/lib/db/statements"
import { detailsFromMatch, type FilledDetail } from "@/lib/fix/match-details"
import { addManualConcertArtwork, chooseConcertArtwork, concertsOfArtist, refreshConcert, removeManualArtwork, renameArtist, reuseManualArtwork, type FieldChange } from "@/lib/fix/local"
import { applyConcertMatch, clearConcertMatch, fetchBand, saveConcertImage } from "@/lib/online/fetch"
import sharp from "sharp"
import { getImage } from "@/lib/online/http"
import { cachedImage } from "@/lib/online/image-cache"
import { deleteMembers } from "@/lib/members/store"
import { audiodbArtists, coverArtSearch, fanartArtist, fanartOptions, isArtworkHost, musicbrainzArtists, tmdbImages, tmdbMovieText, tmdbSearch, type ArtistCandidate, type CoverCandidate, type OnlineImage } from "@/lib/online/providers"
import { EDITING_ENABLED } from "@/lib/edit-mode"
import { err, ok, type Result } from "@/lib/result"
import { syncCandidate } from "@/lib/scan/runner"


function refresh() {
  revalidatePath("/", "layout")
}

function onlineOn(): boolean {
  return getSettings(getDb()).online_artwork
}

export async function refreshFromFiles(concertId: string): Promise<Result<{ changes: FieldChange[] }>> {
  if (!EDITING_ENABLED) return err("readOnly")
  const result = await refreshConcert(getDb(), concertId, syncCandidate)
  if (!result.ok) return err(result.error)
  refresh()
  return ok({ changes: result.changes })
}

export async function searchConcertCovers(input: { concertId: string; query: string }): Promise<Result<{ candidates: CoverCandidate[] }>> {
  if (!EDITING_ENABLED) return err("readOnly")
  if (!onlineOn()) return err("onlineOff")
  const query = input.query.trim().slice(0, 200)
  if (!query) return ok({ candidates: [] })
  const key = getSettings(getDb()).tmdb_api_key
  const [tmdb, mb] = await Promise.all([key ? tmdbSearch(key, query) : Promise.resolve([]), coverArtSearch(query)])
  return ok({ candidates: [...tmdb, ...mb] })
}

/**
 * Applies a chosen cover (pinned), or "None of these" when `candidate` is null. The pick's date, venue
 * and city fill the concert's empty fields as ordinary corrections (`filled` says which).
 */
export async function pickConcertCover(input: { concertId: string; candidate: CoverCandidate | null }): Promise<Result<{ filled: FilledDetail[] }>> {
  if (!EDITING_ENABLED) return err("readOnly")
  const db = getDb()
  const concert = getConcert(db, input.concertId)
  if (!concert) return err("concertNotFound")
  if (!input.candidate) {
    await clearConcertMatch(db, input.concertId)
    refresh()
    return ok({ filled: [] })
  }
  if (!onlineOn()) return err("onlineOff")
  const c = input.candidate
  for (const url of [c.posterUrl, c.backdropUrl]) if (url && !isArtworkHost(url)) return err("invalidImageUrl")
  // TMDb's own page has the tagline ("Nippon Budokan in Tokyo, Japan in May 2005"); the search doesn't.
  const key = getSettings(db).tmdb_api_key
  const text = c.provider === "tmdb" && key ? await tmdbMovieText(key, c.id) : null
  await applyConcertMatch(db, input.concertId, c)
  const filled = detailsFromMatch(
    { title: c.title, overview: text?.overview ?? c.overview, tagline: text?.tagline ?? null, released: text?.released ?? c.released ?? c.year },
    effective(concert),
  )
  if (filled.length) setOverrides(db, input.concertId, Object.fromEntries(filled.map((f) => [f.field, f.value])))
  refresh()
  return ok({ filled })
}

export async function searchBands(query: string): Promise<Result<{ candidates: ArtistCandidate[] }>> {
  if (!EDITING_ENABLED) return err("readOnly")
  if (!onlineOn()) return err("onlineOff")
  const q = query.trim().slice(0, 200)
  if (!q) return ok({ candidates: [] })
  // MusicBrainz first; TheAudioDB when it fails or finds nothing. A failure is reported, not shown as
  // "no results".
  const fromMusicBrainz = await musicbrainzArtists(q)
  if (fromMusicBrainz?.length) return ok({ candidates: fromMusicBrainz })
  const fromAudioDb = await audiodbArtists(q)
  if (fromAudioDb?.length) return ok({ candidates: fromAudioDb })
  if (fromMusicBrainz === null && fromAudioDb === null) return err("bandSearchFailed")
  return ok({ candidates: [] })
}

/** Identifies the concert's band (pinned). `musicbrainzId: null` = "None of these". */
export async function pickBand(input: { concertId: string; musicbrainzId: string | null }): Promise<Result> {
  if (!EDITING_ENABLED) return err("readOnly")
  const db = getDb()
  const concert = getConcert(db, input.concertId)
  if (!concert?.artist_key) return err("concertNotFound")
  const name = effective(concert).artist ?? ""
  if (input.musicbrainzId === null) {
    stmt(db, "UPDATE artist_lookup SET state = 'no_match', pinned = 1 WHERE artist_key = ?").run(concert.artist_key)
    const old = stmt(db, "SELECT id FROM artwork WHERE artist_key = ? AND origin = 'online'").all(concert.artist_key) as { id: string }[]
    for (const o of old) stmt(db, "DELETE FROM artwork WHERE id = ?").run(o.id)
    // Not this band after all: its members go too (spec 017 FR-005).
    await deleteMembers(db, concert.artist_key)
    refresh()
    return ok()
  }
  if (!onlineOn()) return err("onlineOff")
  if (!/^[0-9a-f-]{36}$/.test(input.musicbrainzId)) return err("invalidId")
  await fetchBand(db, concert.artist_key, name, { mbid: input.musicbrainzId }, getSettings(db).fanart_api_key || null)
  refresh()
  return ok()
}

/**
 * `chosen`: the owner pinned it; `inUse`: it's what the concert shows now (pinned or picked automatically).
 * `reuseOf`: one of your images from the other use, offered here too; choosing it crops it for this use.
 */
export type ArtworkOption = ArtworkView & { owner: "concert" | "band"; chosen: boolean; inUse: boolean; removable: boolean; reuseOf?: string; backdrop?: BackdropQuality }

type ArtRole = "poster" | "backdrop"
const ART_ROLES: readonly ArtRole[] = ["poster", "backdrop"]
const rolesFrom = (values: unknown[]): ArtRole[] => ART_ROLES.filter((r) => values.includes(r))

export async function listArtwork(concertId: string): Promise<Result<{ options: ArtworkOption[] }>> {
  if (!EDITING_ENABLED) return err("readOnly")
  const db = getDb()
  const concert = getConcert(db, concertId)
  if (!concert) return err("concertNotFound")
  const logo = artistLogo(db, concert.artist_key)
  const current = resolveConcertArt(db, concert)
  const options = listArtworkFor(db, concert.id, concert.artist_key)
    .filter((r) => r.role !== "logo" || r.id === logo?.id)
    .map((r) => ({ row: r, view: onlyCached(toView(r)) }))
    .filter((x): x is { row: (typeof x)["row"]; view: ArtworkView } => x.view !== null)
    .map(({ row, view }) => ({
      ...view,
      owner: row.concert_id ? ("concert" as const) : ("band" as const),
      chosen: row.id === concert.poster_artwork_id || row.id === concert.backdrop_artwork_id,
      inUse: row.id === current.poster?.id || row.id === current.backdrop?.id,
      removable: row.origin === "manual",
      backdrop: row.role === "backdrop" ? backdropQuality(row) : undefined,
    }))
    // Backdrops: best grade first (spec 009).
    .sort((a, b) => (a.backdrop && b.backdrop ? byGrade(a.backdrop, b.backdrop) : 0))
  // Your images from one use, offered in the other use too (unless already there).
  const manual = options.filter((o) => o.origin === "manual" && o.owner === "concert" && (o.role === "poster" || o.role === "backdrop"))
  const refOf = new Map(listArtworkFor(db, concert.id, null).map((r) => [r.id, r.source_ref]))
  const has = new Set(manual.map((o) => `${o.role}|${refOf.get(o.id)}`))
  const reusable: ArtworkOption[] = manual.flatMap((o) => {
    const other = o.role === "poster" ? "backdrop" : "poster"
    if (has.has(`${other}|${refOf.get(o.id)}`)) return []
    return [{ ...o, id: `reuse-${o.id}`, role: other, chosen: false, inUse: false, removable: false, reuseOf: o.id }]
  })
  return ok({ options: [...options, ...reusable] })
}

export async function chooseArtwork(input: { concertId: string; role: "poster" | "backdrop"; artworkId: string | null }): Promise<Result> {
  if (!EDITING_ENABLED) return err("readOnly")
  if (!chooseConcertArtwork(getDb(), input.concertId, input.role, input.artworkId)) return err("invalidArtwork")
  refresh()
  return ok()
}

/**
 * Stores one image of yours for every use picked (poster and/or backdrop), each cropped for its shape,
 * and puts it in use there, so the same picture never has to be added twice.
 */
async function addOwnArtwork(concertId: string, roles: ArtRole[], bytes: Uint8Array, sourceRef: string): Promise<Result> {
  if (roles.length === 0) return err("noArtworkRole")
  const db = getDb()
  if (!getConcert(db, concertId)) return err("concertNotFound")
  try {
    for (const role of roles) {
      const id = await addManualConcertArtwork(db, concertId, role, bytes, sourceRef)
      chooseConcertArtwork(db, concertId, role, id)
    }
  } catch {
    return err("invalidImage")
  }
  refresh()
  return ok()
}

/** Uses one of your images (from the other use) here too, cropped for this shape, and puts it in use. */
export async function reuseArtwork(input: { concertId: string; artworkId: string; role: ArtRole }): Promise<Result> {
  if (!EDITING_ENABLED) return err("readOnly")
  if (!ART_ROLES.includes(input.role)) return err("invalidArtwork")
  const db = getDb()
  let id: string | null
  try {
    id = await reuseManualArtwork(db, input.concertId, input.artworkId, input.role)
  } catch {
    return err("invalidImage")
  }
  if (!id) return err("invalidArtwork")
  chooseConcertArtwork(db, input.concertId, input.role, id)
  refresh()
  return ok()
}

/** Upload your own artwork (FR-046): form fields `concertId`, `file` and one `role` per use. */
export async function uploadArtwork(formData: FormData): Promise<Result> {
  if (!EDITING_ENABLED) return err("readOnly")
  const file = formData.get("file")
  if (!(file instanceof File) || file.size === 0) return err("noFile")
  if (file.size > MAX_IMAGE_BYTES || !file.type.startsWith("image/")) return err("invalidImage")
  const roles = rolesFrom(formData.getAll("role"))
  // A fresh token per upload: two different files with the same name stay two images.
  const sourceRef = `upload:${crypto.randomUUID().slice(0, 8)}:${file.name.slice(0, 200)}`
  return addOwnArtwork(String(formData.get("concertId") ?? ""), roles, new Uint8Array(await file.arrayBuffer()), sourceRef)
}

/** Your own artwork from a web address (downloaded once; needs online lookups on). */
export async function artworkFromUrl(input: { concertId: string; roles: ArtRole[]; url: string }): Promise<Result> {
  if (!EDITING_ENABLED) return err("readOnly")
  if (!onlineOn()) return err("onlineOff")
  let parsed: URL
  try {
    parsed = new URL(input.url)
  } catch {
    return err("invalidImageUrl")
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return err("invalidImageUrl")
  if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.|\[?::1)/.test(parsed.hostname)) return err("invalidImageUrl")
  const roles = rolesFrom(input.roles)
  if (roles.length === 0) return err("noArtworkRole")
  const bytes = await getImage(parsed.toString())
  if (!bytes) return err("invalidImage")
  return addOwnArtwork(input.concertId, roles, bytes, parsed.toString())
}

export async function removeArtwork(artworkId: string): Promise<Result> {
  if (!EDITING_ENABLED) return err("readOnly")
  if (!(await removeManualArtwork(getDb(), artworkId))) return err("invalidArtwork")
  refresh()
  return ok()
}

export async function renamePreview(concertId: string): Promise<Result<{ from: string; count: number }>> {
  if (!EDITING_ENABLED) return err("readOnly")
  const db = getDb()
  const concert = getConcert(db, concertId)
  if (!concert?.artist_key) return err("concertNotFound")
  return ok({ from: effective(concert).artist ?? "", count: concertsOfArtist(db, concert.artist_key).length })
}

export async function renameArtistEverywhere(input: { concertId: string; to: string }): Promise<Result<{ count: number }>> {
  if (!EDITING_ENABLED) return err("readOnly")
  const db = getDb()
  const concert = getConcert(db, input.concertId)
  if (!concert?.artist_key) return err("concertNotFound")
  const count = renameArtist(db, concert.artist_key, input.to)
  refresh()
  return ok({ count })
}

/** Why a source has nothing to offer in "Find online images" (shown as a hint, not an error). */
export type OnlineSourceNote = "tmdbNoKey" | "tmdbNotMatched" | "tmdbFailed" | "fanartNoKey" | "fanartNoBand" | "fanartFailed"

/**
 * Posters and backdrops to pick from, from TMDb (the concert's matched film) and fanart.tv (its
 * identified band, plus the album cover when the concert is matched to a MusicBrainz release).
 * Only ids are sent (TMDb film id, MusicBrainz ids); nothing is downloaded until you pick one.
 */
export async function onlineArtworkOptions(concertId: string): Promise<Result<{ posters: OnlineImage[]; backdrops: OnlineImage[]; notes: OnlineSourceNote[] }>> {
  if (!EDITING_ENABLED) return err("readOnly")
  if (!onlineOn()) return err("onlineOff")
  const db = getDb()
  const concert = getConcert(db, concertId)
  if (!concert) return err("concertNotFound")
  const settings = getSettings(db)
  const posters: OnlineImage[] = []
  const backdrops: OnlineImage[] = []
  const notes: OnlineSourceNote[] = []

  if (!settings.tmdb_api_key) notes.push("tmdbNoKey")
  else if (concert.match_provider !== "tmdb" || !concert.match_id) notes.push("tmdbNotMatched")
  else {
    const tmdb = await tmdbImages(settings.tmdb_api_key, concert.match_id)
    if (!tmdb) notes.push("tmdbFailed")
    else {
      posters.push(...tmdb.posters)
      backdrops.push(...tmdb.backdrops)
    }
  }

  const band = concert.artist_key
    ? (stmt(db, "SELECT musicbrainz_id FROM artist_lookup WHERE artist_key = ? AND musicbrainz_id IS NOT NULL").get(concert.artist_key) as { musicbrainz_id: string } | undefined)
    : undefined
  if (!settings.fanart_api_key) notes.push("fanartNoKey")
  else if (!band) notes.push("fanartNoBand")
  else {
    const fanart = await fanartArtist(settings.fanart_api_key, band.musicbrainz_id)
    if (!fanart) notes.push("fanartFailed")
    else {
      const options = fanartOptions(fanart, concert.match_provider === "musicbrainz" ? concert.match_id : null)
      posters.push(...options.posters)
      backdrops.push(...options.backdrops)
    }
  }
  return ok({ posters, backdrops, notes })
}

/**
 * Sizes of online images that came without one (fanart.tv), read from the image itself. The download
 * is shared with the preview thumbnail (`cachedImage`), so asking costs no extra traffic.
 */
export async function onlineImageSizes(urls: string[]): Promise<Result<{ sizes: Record<string, { width: number; height: number }> }>> {
  if (!EDITING_ENABLED) return err("readOnly")
  if (!onlineOn()) return err("onlineOff")
  const wanted = [...new Set(urls)].filter(isArtworkHost).slice(0, 40)
  const sizes: Record<string, { width: number; height: number }> = {}
  // A few at a time, like a browser loading the previews.
  for (let i = 0; i < wanted.length; i += 4) {
    await Promise.all(
      wanted.slice(i, i + 4).map(async (url) => {
        try {
          const bytes = await cachedImage(url)
          if (!bytes) return
          const meta = await sharp(bytes).metadata()
          if (!meta.width || !meta.height) return
          const turned = (meta.orientation ?? 1) >= 5
          sizes[url] = turned ? { width: meta.height, height: meta.width } : { width: meta.width, height: meta.height }
        } catch {
          // unreadable or offline: no size shown
        }
      }),
    )
  }
  return ok({ sizes })
}

/** Downloads a picked online image (TMDb / fanart.tv), fits it to the role and puts it in use. */
export async function pickOnlineArtwork(input: { concertId: string; url: string; role: ArtRole }): Promise<Result> {
  if (!EDITING_ENABLED) return err("readOnly")
  if (!onlineOn()) return err("onlineOff")
  if (!ART_ROLES.includes(input.role) || !isArtworkHost(input.url)) return err("invalidImageUrl")
  const db = getDb()
  if (!getConcert(db, input.concertId)) return err("concertNotFound")
  const id = await saveConcertImage(db, input.concertId, input.role, input.url, false)
  if (!id) return err("invalidImage")
  chooseConcertArtwork(db, input.concertId, input.role, id)
  refresh()
  return ok()
}
