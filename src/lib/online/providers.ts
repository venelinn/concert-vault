// Metadata providers (research R12, R12a). Only artist / title / year leave the machine.

import { getImage, getJson } from "./http.ts"
import { pickMovie, titleScore, type MovieCandidate } from "./match.ts"

export type CoverResult = {
  provider: "tmdb" | "musicbrainz"
  id: string
  title: string
  plot: string | null
  posterUrl: string | null
  backdropUrl: string | null
}

/** TMDb search (owner's v3 key). Tries "title" then "artist title". */
export async function tmdbFind(key: string, q: { artist: string | null; title: string | null; year: number | null }): Promise<CoverResult | null> {
  const queries = [q.title, [q.artist, q.title].filter(Boolean).join(" ")].filter((v, i, a): v is string => Boolean(v) && a.indexOf(v) === i)
  for (const query of queries) {
    const url = new URL("https://api.themoviedb.org/3/search/movie")
    url.searchParams.set("api_key", key)
    url.searchParams.set("query", query)
    url.searchParams.set("include_adult", "false")
    const data = await getJson<{ results?: (MovieCandidate & { overview?: string; backdrop_path?: string | null })[] }>(url.toString())
    const pick = pickMovie(data?.results ?? [], q) as (MovieCandidate & { overview?: string; backdrop_path?: string | null }) | null
    if (pick) {
      return {
        provider: "tmdb",
        id: String(pick.id),
        title: pick.title,
        plot: pick.overview || null,
        // Originals (often 2000×3000 posters / 3840×2160 backdrops); resized locally, never upscaled.
        posterUrl: pick.poster_path ? `https://image.tmdb.org/t/p/original${pick.poster_path}` : null,
        backdropUrl: pick.backdrop_path ? `https://image.tmdb.org/t/p/original${pick.backdrop_path}` : null,
      }
    }
  }
  return null
}

export type CoverCandidate = {
  provider: "tmdb" | "musicbrainz"
  id: string
  title: string
  year: string | null
  overview: string | null
  posterUrl: string | null
  backdropUrl: string | null
  /** Small image for the candidate list (proxied through the app). */
  thumbUrl: string | null
}

/** Hosts the app may download chosen artwork from (prevents fetching arbitrary URLs). */
export const ARTWORK_HOSTS = ["image.tmdb.org", "coverartarchive.org", "archive.org", "www.theaudiodb.com", "r2.theaudiodb.com"]

export function isArtworkHost(url: string): boolean {
  try {
    const u = new URL(url)
    return u.protocol === "https:" && ARTWORK_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`))
  } catch {
    return false
  }
}

/** Free-text TMDb search for "Identify concert" (FR-044 extended to concerts). Up to 10 results. */
export async function tmdbSearch(key: string, query: string): Promise<CoverCandidate[]> {
  const url = new URL("https://api.themoviedb.org/3/search/movie")
  url.searchParams.set("api_key", key)
  url.searchParams.set("query", query)
  url.searchParams.set("include_adult", "false")
  const data = await getJson<{ results?: (MovieCandidate & { overview?: string; backdrop_path?: string | null })[] }>(url.toString())
  return (data?.results ?? []).slice(0, 10).map((m) => ({
    provider: "tmdb",
    id: String(m.id),
    title: m.title,
    year: m.release_date?.slice(0, 4) || null,
    overview: m.overview || null,
    posterUrl: m.poster_path ? `https://image.tmdb.org/t/p/original${m.poster_path}` : null,
    backdropUrl: m.backdrop_path ? `https://image.tmdb.org/t/p/original${m.backdrop_path}` : null,
    thumbUrl: m.poster_path ? `https://image.tmdb.org/t/p/w185${m.poster_path}` : null,
  }))
}

/** Free-text MusicBrainz release-group search with Cover Art Archive fronts. Up to 10 results. */
export async function coverArtSearch(query: string): Promise<CoverCandidate[]> {
  const url = new URL("https://musicbrainz.org/ws/2/release-group/")
  url.searchParams.set("query", query)
  url.searchParams.set("fmt", "json")
  url.searchParams.set("limit", "10")
  const data = await getJson<{ "release-groups"?: ReleaseGroup[] }>(url.toString())
  return (data?.["release-groups"] ?? []).map((rg) => ({
    provider: "musicbrainz",
    id: rg.id,
    title: `${rg["artist-credit"]?.[0]?.name ? `${rg["artist-credit"][0].name} — ` : ""}${rg.title}`,
    year: rg["first-release-date"]?.slice(0, 4) || null,
    overview: null,
    posterUrl: `https://coverartarchive.org/release-group/${rg.id}/front-1200`,
    backdropUrl: null,
    thumbUrl: `https://coverartarchive.org/release-group/${rg.id}/front-250`,
  }))
}

export type ArtistCandidate = { musicbrainzId: string; name: string; disambiguation: string | null; country: string | null; lifeSpan: string | null; type: string | null }

/** MusicBrainz artist search for "Identify band" (research R15). */
export async function musicbrainzArtists(query: string): Promise<ArtistCandidate[]> {
  const url = new URL("https://musicbrainz.org/ws/2/artist/")
  url.searchParams.set("query", query)
  url.searchParams.set("fmt", "json")
  url.searchParams.set("limit", "10")
  const data = await getJson<{
    artists?: { id: string; name: string; disambiguation?: string; country?: string; type?: string; "life-span"?: { begin?: string; end?: string; ended?: boolean } }[]
  }>(url.toString())
  return (data?.artists ?? []).map((a) => {
    const ls = a["life-span"]
    const life = ls?.begin ? `${ls.begin.slice(0, 4)}–${ls.ended ? (ls.end?.slice(0, 4) ?? "") : ""}` : null
    return { musicbrainzId: a.id, name: a.name, disambiguation: a.disambiguation || null, country: a.country || null, lifeSpan: life, type: a.type || null }
  })
}

/** TheAudioDB by MusicBrainz id (an identified band), with the Wikipedia fallback biography. */
export async function bandFindByMbid(mbid: string, name: string): Promise<BandInfo | null> {
  const data = await getJson<{ artists?: AudioDbArtist[] | null }>(`https://www.theaudiodb.com/api/v1/json/${KEY}/artist-mb.php?i=${encodeURIComponent(mbid)}`)
  const a = data?.artists?.[0]
  if (!a) {
    const fallback = await bandFind(name)
    return fallback ? { ...fallback, musicbrainzId: mbid } : null
  }
  const formed = Number(a.intFormedYear)
  let biography = a.strBiographyEN || a.strBiography || null
  let bioSource: BandInfo["bioSource"] = biography ? "theaudiodb" : null
  if (!biography) {
    const wiki = await getJson<{ extract?: string; type?: string }>(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(a.strArtist.replace(/ /g, "_"))}`)
    if (wiki?.extract && wiki.type !== "disambiguation") {
      biography = wiki.extract
      bioSource = "wikipedia"
    }
  }
  return {
    providerId: a.idArtist,
    musicbrainzId: mbid,
    name: a.strArtist,
    biography,
    bioSource,
    genre: a.strGenre || null,
    origin: a.strCountry || null,
    formedYear: Number.isFinite(formed) && formed > 1800 ? formed : null,
    website: a.strWebsite || null,
    thumbUrl: a.strArtistThumb || null,
    fanartUrl: a.strArtistFanart || null,
    logoUrl: a.strArtistLogo || null,
  }
}

/** Checks a TMDb key without searching anything personal. */
export async function tmdbKeyValid(key: string): Promise<boolean> {
  const data = await getJson<{ images?: unknown }>(`https://api.themoviedb.org/3/configuration?api_key=${encodeURIComponent(key)}`)
  return Boolean(data?.images)
}

type ReleaseGroup = { id: string; title: string; score?: number; "first-release-date"?: string; "artist-credit"?: { name: string }[] }

/** MusicBrainz release-group search → Cover Art Archive front cover. */
export async function coverArtFind(q: { artist: string | null; title: string | null; year: number | null }): Promise<CoverResult | null> {
  if (!q.artist || !q.title) return null
  const esc = (v: string) => v.replace(/["\\]/g, " ")
  const url = new URL("https://musicbrainz.org/ws/2/release-group/")
  url.searchParams.set("query", `artist:"${esc(q.artist)}" AND releasegroup:"${esc(q.title)}"`)
  url.searchParams.set("fmt", "json")
  url.searchParams.set("limit", "5")
  const data = await getJson<{ "release-groups"?: ReleaseGroup[] }>(url.toString())
  const pick = (data?.["release-groups"] ?? []).find((rg) => (rg.score ?? 0) >= 85 && titleScore(q.title ?? "", rg.title) >= 0.6)
  if (!pick) return null
  return {
    provider: "musicbrainz",
    id: pick.id,
    title: pick.title,
    plot: null,
    posterUrl: `https://coverartarchive.org/release-group/${pick.id}/front-1200`,
    backdropUrl: null,
  }
}

export type BandInfo = {
  providerId: string | null
  musicbrainzId: string | null
  name: string
  biography: string | null
  bioSource: "theaudiodb" | "wikipedia" | null
  genre: string | null
  origin: string | null
  formedYear: number | null
  website: string | null
  thumbUrl: string | null
  fanartUrl: string | null
  logoUrl: string | null
}

type AudioDbArtist = {
  idArtist: string
  strArtist: string
  strMusicBrainzID?: string | null
  strBiographyEN?: string | null
  strBiography?: string | null
  strGenre?: string | null
  strCountry?: string | null
  intFormedYear?: string | null
  strWebsite?: string | null
  strArtistThumb?: string | null
  strArtistFanart?: string | null
  strArtistLogo?: string | null
}

const KEY = process.env.THEAUDIODB_API_KEY || "123"

/** TheAudioDB artist (exact normalized name), with the Wikipedia summary as a biography fallback. */
export async function bandFind(artist: string): Promise<BandInfo | null> {
  const data = await getJson<{ artists?: AudioDbArtist[] | null }>(
    `https://www.theaudiodb.com/api/v1/json/${KEY}/search.php?s=${encodeURIComponent(artist)}`,
  )
  const a = (data?.artists ?? []).find((x) => titleScore(artist, x.strArtist) >= 0.99) ?? null
  let biography = a?.strBiographyEN || a?.strBiography || null
  let bioSource: BandInfo["bioSource"] = biography ? "theaudiodb" : null
  if (!biography) {
    const wiki = await getJson<{ extract?: string; type?: string }>(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(artist.replace(/ /g, "_"))}`,
    )
    if (wiki?.extract && wiki.type !== "disambiguation") {
      biography = wiki.extract
      bioSource = "wikipedia"
    }
  }
  if (!a && !biography) return null
  const formed = Number(a?.intFormedYear)
  return {
    providerId: a?.idArtist ?? null,
    musicbrainzId: a?.strMusicBrainzID || null,
    name: a?.strArtist ?? artist,
    biography,
    bioSource,
    genre: a?.strGenre || null,
    origin: a?.strCountry || null,
    formedYear: Number.isFinite(formed) && formed > 1800 ? formed : null,
    website: a?.strWebsite || null,
    thumbUrl: a?.strArtistThumb || null,
    fanartUrl: a?.strArtistFanart || null,
    logoUrl: a?.strArtistLogo || null,
  }
}

export { getImage }
