// Metadata providers (research R12, R12a). Only artist / title / year leave the machine.

import { bandNameVariants } from "../various.ts"
import { parseMembers, parsePageImages, parsePortraits, parseSitelinks, portraitsQuery, type MbArtistRels, type ParsedMember } from "../members/parse.ts"
import { fetchStatus, getImage, getJson, tryJson } from "./http.ts"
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
  /** The first release, "YYYY-MM-DD" (or shorter). */
  released: string | null
  overview: string | null
  posterUrl: string | null
  backdropUrl: string | null
  /** Small image for the candidate list (proxied through the app). */
  thumbUrl: string | null
}

/** Hosts the app may download chosen artwork from (prevents fetching arbitrary URLs). */
export const ARTWORK_HOSTS = ["image.tmdb.org", "coverartarchive.org", "archive.org", "www.theaudiodb.com", "r2.theaudiodb.com", "assets.fanart.tv", "commons.wikimedia.org", "upload.wikimedia.org", "thumb.wikimedia.org"]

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
    released: m.release_date || null,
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
    released: rg["first-release-date"] || null,
    overview: null,
    posterUrl: `https://coverartarchive.org/release-group/${rg.id}/front-1200`,
    backdropUrl: null,
    thumbUrl: `https://coverartarchive.org/release-group/${rg.id}/front-250`,
  }))
}

export type ArtistCandidate = { musicbrainzId: string; name: string; disambiguation: string | null; country: string | null; lifeSpan: string | null; type: string | null }

/** MusicBrainz artist search for "Identify band" (research R15). `null` = the lookup failed. */
export async function musicbrainzArtists(query: string): Promise<ArtistCandidate[] | null> {
  const url = new URL("https://musicbrainz.org/ws/2/artist/")
  url.searchParams.set("query", query)
  url.searchParams.set("fmt", "json")
  url.searchParams.set("limit", "10")
  const data = await tryJson<{
    artists?: { id: string; name: string; disambiguation?: string; country?: string; type?: string; "life-span"?: { begin?: string; end?: string; ended?: boolean } }[]
  }>(url.toString())
  if (!data) return null
  return (data.artists ?? []).map((a) => {
    const ls = a["life-span"]
    const life = ls?.begin ? `${ls.begin.slice(0, 4)}–${ls.ended ? (ls.end?.slice(0, 4) ?? "") : ""}` : null
    return { musicbrainzId: a.id, name: a.name, disambiguation: a.disambiguation || null, country: a.country || null, lifeSpan: life, type: a.type || null }
  })
}

/**
 * TheAudioDB name search, the fallback for "Identify band" when MusicBrainz fails or finds nothing.
 * Only artists that carry a MusicBrainz id are offered (picking a band pins that id). `null` = failed.
 */
export async function audiodbArtists(query: string): Promise<ArtistCandidate[] | null> {
  const data = await tryJson<{ artists?: AudioDbArtist[] | null }>(`https://www.theaudiodb.com/api/v1/json/${KEY}/search.php?s=${encodeURIComponent(query)}`)
  if (!data) return null
  return (data.artists ?? [])
    .filter((a) => a.strMusicBrainzID)
    .map((a) => ({
      musicbrainzId: a.strMusicBrainzID!,
      name: a.strArtist,
      disambiguation: a.strGenre || null,
      country: a.strCountry || null,
      lifeSpan: a.intFormedYear ? `${a.intFormedYear}–` : null,
      type: null,
    }))
}

/** TheAudioDB by MusicBrainz id (an identified band), with the Wikipedia fallback biography. */
export async function bandFindByMbid(mbid: string, name: string): Promise<BandInfo | null> {
  const data = await getJson<{ artists?: AudioDbArtist[] | null }>(`https://www.theaudiodb.com/api/v1/json/${KEY}/artist-mb.php?i=${encodeURIComponent(mbid)}`)
  const a = data?.artists?.[0]
  // TheAudioDB doesn't know every band (e.g. Slash featuring Myles Kennedy and the Conspirators):
  // MusicBrainz itself has the facts, and Wikipedia (through Wikidata) the biography.
  if (!a) return bandFromMusicBrainz(mbid, name)
  const formed = Number(a.intFormedYear)
  // The owner picked this exact band, so the bio comes from the Wikipedia article MusicBrainz links to
  // it: TheAudioDB's texts are community-edited and sometimes describe someone else (its entry for
  // Slash featuring Myles Kennedy and the Conspirators carries Myles Kennedy's own biography).
  const linked = await wikipediaForMusicBrainz(mbid)
  let biography = linked.bio
  let bioSource: BandInfo["bioSource"] = biography ? "wikipedia" : null
  if (!biography) {
    const audiodb = a.strBiographyEN || a.strBiography || null
    // A band's entry carrying a person's life story is wrong data: better no bio than the wrong one.
    const band = linked.group || /\b(?:feat\.?|featuring|and the)\b|&/i.test(a.strArtist)
    biography = audiodb && !(band && readsLikePersonBio(audiodb)) ? audiodb : null
    bioSource = biography ? "theaudiodb" : null
  }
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

type MbArtist = {
  id: string
  name: string
  type?: string
  area?: { name?: string } | null
  "begin-area"?: { name?: string } | null
  "life-span"?: { begin?: string }
  genres?: { name: string; count: number }[]
  relations?: { type: string; url?: { resource: string } }[]
}

const titleCase = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase())

/** English Wikipedia summary for a Wikidata item (only the item id is sent). */
async function wikipediaForWikidata(qid: string): Promise<string | null> {
  const data = await tryJson<{ entities?: Record<string, { sitelinks?: { enwiki?: { title?: string } } }> }>(`https://www.wikidata.org/wiki/Special:EntityData/${encodeURIComponent(qid)}.json`)
  const title = data?.entities?.[qid]?.sitelinks?.enwiki?.title
  if (!title) return null
  const wiki = await tryJson<{ extract?: string; type?: string }>(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, "_"))}`)
  return wiki?.extract && wiki.type !== "disambiguation" ? wiki.extract : null
}

/** The Wikipedia summary MusicBrainz links to this artist (through Wikidata), and whether it's a group. */
async function wikipediaForMusicBrainz(mbid: string): Promise<{ bio: string | null; group: boolean }> {
  const a = await tryJson<MbArtist>(`https://musicbrainz.org/ws/2/artist/${encodeURIComponent(mbid)}?inc=url-rels&fmt=json`)
  const qid = a?.relations?.find((r) => r.type === "wikidata")?.url?.resource?.split("/").pop()
  return { bio: qid ? await wikipediaForWikidata(qid) : null, group: a?.type === "Group" }
}

/** A biography that opens like one person's ("Myles R. Kennedy (born November 27, 1969) is …"). */
export function readsLikePersonBio(text: string): boolean {
  return /^[^()]{0,120}\((?:born|b\.)\s/i.test(text.trim())
}

/** Band info from MusicBrainz (by id): name, origin, formed year, genre, website, and the Wikipedia bio. */
export async function bandFromMusicBrainz(mbid: string, fallbackName: string): Promise<BandInfo | null> {
  const a = await tryJson<MbArtist>(`https://musicbrainz.org/ws/2/artist/${encodeURIComponent(mbid)}?inc=url-rels+genres&fmt=json`)
  if (!a?.id) return null
  const rel = (type: string) => a.relations?.find((r) => r.type === type)?.url?.resource ?? null
  const qid = rel("wikidata")?.split("/").pop() ?? null
  let biography = qid ? await wikipediaForWikidata(qid) : null
  if (!biography) {
    const wiki = await tryJson<{ extract?: string; type?: string }>(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(a.name.replace(/ /g, "_"))}`)
    if (wiki?.extract && wiki.type !== "disambiguation") biography = wiki.extract
  }
  const top = [...(a.genres ?? [])].sort((x, y) => y.count - x.count)[0]?.name
  const formed = Number(a["life-span"]?.begin?.slice(0, 4))
  return {
    providerId: null,
    musicbrainzId: mbid,
    name: a.name || fallbackName,
    biography,
    bioSource: biography ? "wikipedia" : null,
    genre: top ? titleCase(top) : null,
    origin: [a["begin-area"]?.name, a.area?.name].filter((v, i, all): v is string => Boolean(v) && all.indexOf(v) === i).join(", ") || null,
    formedYear: Number.isFinite(formed) && formed > 1800 ? formed : null,
    website: rel("official homepage"),
    thumbUrl: null,
    fanartUrl: null,
    logoUrl: null,
  }
}

/** A band whose name MusicBrainz knows exactly ("ft." / "featuring", "&" / "and" and case aside). */
export async function musicbrainzExact(name: string): Promise<string | null> {
  const norm = (s: string) =>
    s.toLowerCase().replace(/\b(ft|feat)\.?(?=\s)/g, "featuring").replace(/&/g, "and").replace(/[^a-z0-9]+/g, " ").trim()
  const candidates = await musicbrainzArtists(name)
  return candidates?.find((c) => norm(c.name) === norm(name))?.musicbrainzId ?? null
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
export async function bandFind(name: string): Promise<BandInfo | null> {
  // "Heaven and Hell" is listed as "Heaven & Hell"; "Slash ft. …" as "Slash" (see bandNameVariants).
  const variants = bandNameVariants(name)
  let a: AudioDbArtist | null = null
  let artist = name
  for (const v of variants) {
    const data = await getJson<{ artists?: AudioDbArtist[] | null }>(`https://www.theaudiodb.com/api/v1/json/${KEY}/search.php?s=${encodeURIComponent(v)}`)
    a = (data?.artists ?? []).find((x) => titleScore(v, x.strArtist) >= 0.99) ?? null
    if (a) {
      artist = v
      break
    }
  }
  let biography = a?.strBiographyEN || a?.strBiography || null
  let bioSource: BandInfo["bioSource"] = biography ? "theaudiodb" : null
  for (const v of a ? [artist] : variants) {
    if (biography) break
    const wiki = await getJson<{ extract?: string; type?: string }>(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(v.replace(/ /g, "_"))}`,
    )
    if (wiki?.extract && wiki.type !== "disambiguation") {
      biography = wiki.extract
      bioSource = "wikipedia"
      artist = v
    }
  }
  if (!a && !biography) {
    // Not on TheAudioDB or Wikipedia under that name: a band MusicBrainz knows by exactly this name.
    const mbid = await musicbrainzExact(name)
    return mbid ? bandFindByMbid(mbid, name) : null
  }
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

// ---------- fanart.tv (personal API key; looked up by MusicBrainz artist id) ----------

type FanartImage = { url?: string; likes?: string | number }
type FanartArtist = {
  artistbackground?: FanartImage[]
  artistthumb?: FanartImage[]
  hdmusiclogo?: FanartImage[]
  musiclogo?: FanartImage[]
  /** Per MusicBrainz release group: its covers (1:1, 1000×1000). */
  albums?: Record<string, { albumcover?: FanartImage[] }>
}

/**
 * fanart.tv images for one artist, best (most liked) first. Shapes: artistbackground 16:9
 * (1920×1080), artistthumb 1:1 (1000×1000), hdmusiclogo 800×310 with transparency. Only the
 * MusicBrainz id is sent. `null` = the lookup failed; an artist fanart.tv doesn't know → empty lists.
 */
export type FanartImages = { backgrounds: string[]; thumbs: string[]; logo: string | null; albums: Record<string, string[]> }

const byLikes = (list: FanartImage[] | undefined): string[] =>
  (list ?? [])
    .filter((i): i is FanartImage & { url: string } => typeof i.url === "string" && isArtworkHost(i.url))
    .sort((a, b) => Number(b.likes ?? 0) - Number(a.likes ?? 0))
    .map((i) => i.url)

export async function fanartArtist(apiKey: string, mbid: string): Promise<FanartImages | null> {
  if (!/^[0-9a-f-]{36}$/i.test(mbid)) return { backgrounds: [], thumbs: [], logo: null, albums: {} }
  const url = `https://webservice.fanart.tv/v3/music/${mbid}?api_key=${encodeURIComponent(apiKey)}`
  const data = await tryJson<FanartArtist>(url)
  if (!data) return null
  return {
    backgrounds: byLikes(data.artistbackground),
    thumbs: byLikes(data.artistthumb),
    logo: byLikes(data.hdmusiclogo)[0] ?? byLikes(data.musiclogo)[0] ?? null,
    albums: Object.fromEntries(Object.entries(data.albums ?? {}).map(([rgid, a]) => [rgid, byLikes(a.albumcover)])),
  }
}

/** Checks a fanart.tv key with a fixed, public artist id (no personal data): a bad key is refused (401). */
export async function fanartKeyValid(apiKey: string): Promise<boolean> {
  try {
    const res = await fetchStatus(`https://webservice.fanart.tv/v3/music/0383dadf-2a4e-4d10-a46a-e9e041da8eb3?api_key=${encodeURIComponent(apiKey)}`)
    return res !== null && res !== 401 && res !== 403
  } catch {
    return false
  }
}

// ---------- Images to pick from in "Fix details & artwork" ----------

/** One image offered in the Fix modal: full-size `url` (downloaded only when picked) and a small preview. */
export type OnlineImage = { url: string; thumb: string; width: number | null; height: number | null; source: "tmdb" | "fanart"; kind: "poster" | "backdrop" | "photo" | "album" }

type TmdbImage = { file_path: string; width?: number; height?: number; vote_average?: number; vote_count?: number; iso_639_1?: string | null }

/** All posters and backdrops TMDb has for a matched film (English or no text first), best voted first. */
export async function tmdbImages(key: string, movieId: string, kind: "movie" | "tv" = "movie"): Promise<{ posters: OnlineImage[]; backdrops: OnlineImage[] } | null> {
  if (!/^\d+$/.test(movieId)) return { posters: [], backdrops: [] }
  // "tv": a TV show's images (spec 013), by its TMDb TV id.
  const url = new URL(`https://api.themoviedb.org/3/${kind}/${movieId}/images`)
  url.searchParams.set("api_key", key)
  url.searchParams.set("include_image_language", "en,null")
  const data = await tryJson<{ posters?: TmdbImage[]; backdrops?: TmdbImage[] }>(url.toString())
  if (!data) return null
  const map = (list: TmdbImage[] | undefined, kind: "poster" | "backdrop", thumbSize: string): OnlineImage[] =>
    (list ?? [])
      .slice()
      .sort((a, b) => (b.vote_count ?? 0) - (a.vote_count ?? 0) || (b.vote_average ?? 0) - (a.vote_average ?? 0))
      .slice(0, 16)
      .map((i) => ({
        url: `https://image.tmdb.org/t/p/original${i.file_path}`,
        thumb: `https://image.tmdb.org/t/p/${thumbSize}${i.file_path}`,
        width: i.width ?? null,
        height: i.height ?? null,
        source: "tmdb" as const,
        kind,
      }))
  return { posters: map(data.posters, "poster", "w342"), backdrops: map(data.backdrops, "backdrop", "w780") }
}

/** A matched film's TMDb genres, keywords and studios, lower case (spec 012 FR-002). Sends only the TMDb id. */
export async function tmdbFacts(key: string, movieId: string): Promise<{ genres: string[]; keywords: string[]; companies: string[] } | null> {
  if (!/^\d+$/.test(movieId)) return { genres: [], keywords: [], companies: [] }
  const url = new URL(`https://api.themoviedb.org/3/movie/${movieId}`)
  url.searchParams.set("api_key", key)
  url.searchParams.set("append_to_response", "keywords")
  type Named = { name?: string }
  const data = await tryJson<{ genres?: Named[]; production_companies?: Named[]; keywords?: { keywords?: Named[] } }>(url.toString())
  if (!data) return null
  const names = (list: Named[] | undefined) => (list ?? []).map((x) => x.name?.toLowerCase().trim()).filter((x): x is string => Boolean(x))
  return { genres: names(data.genres), keywords: names(data.keywords?.keywords), companies: names(data.production_companies) }
}

/** A picked film's own words, read for its date, venue and city (Fix → Concert poster). Sends only the TMDb id. */
export async function tmdbMovieText(key: string, movieId: string): Promise<{ overview: string | null; tagline: string | null; released: string | null } | null> {
  if (!/^\d+$/.test(movieId)) return null
  const url = new URL(`https://api.themoviedb.org/3/movie/${movieId}`)
  url.searchParams.set("api_key", key)
  const data = await tryJson<{ overview?: string; tagline?: string; release_date?: string }>(url.toString())
  if (!data) return null
  return { overview: data.overview?.trim() || null, tagline: data.tagline?.trim() || null, released: data.release_date || null }
}

/** fanart.tv images as Fix-modal options (previews are made small by the app's thumbnail route). */
export function fanartOptions(images: FanartImages, releaseGroupId: string | null): { posters: OnlineImage[]; backdrops: OnlineImage[] } {
  const opt = (url: string, kind: OnlineImage["kind"]): OnlineImage => ({ url, thumb: url, width: null, height: null, source: "fanart", kind })
  const albums = releaseGroupId ? (images.albums[releaseGroupId] ?? []) : []
  return {
    posters: [...albums.map((u) => opt(u, "album")), ...images.thumbs.map((u) => opt(u, "photo"))].slice(0, 16),
    backdrops: images.backgrounds.slice(0, 16).map((u) => opt(u, "backdrop")),
  }
}

export type TmdbTvEpisode = { season: number; episode: number; name: string; overview: string | null; airDate: string | null }

/**
 * A TV show on TMDb by its name (spec 013): its id, overview and the episodes of the seasons asked for.
 * Sends only the show's name, then TMDb ids and season numbers.
 */
export async function tmdbTvShow(key: string, name: string, seasons: number[] | "all"): Promise<{ id: string; overview: string | null; episodes: TmdbTvEpisode[] } | null> {
  const search = new URL("https://api.themoviedb.org/3/search/tv")
  search.searchParams.set("api_key", key)
  search.searchParams.set("query", name)
  const found = await tryJson<{ results?: { id: number; name?: string; overview?: string }[] }>(search.toString())
  const show = found?.results?.[0]
  if (!show) return null
  let wanted = seasons === "all" ? [] : seasons
  if (seasons === "all") {
    // Every season the show has (episodes named after their subject can be in any of them).
    const details = new URL(`https://api.themoviedb.org/3/tv/${show.id}`)
    details.searchParams.set("api_key", key)
    const info = await tryJson<{ seasons?: { season_number: number }[] }>(details.toString())
    wanted = (info?.seasons ?? []).map((x) => x.season_number).filter((n) => n > 0).slice(0, 30)
  }
  const episodes: TmdbTvEpisode[] = []
  for (const season of [...new Set(wanted)]) {
    const url = new URL(`https://api.themoviedb.org/3/tv/${show.id}/season/${season}`)
    url.searchParams.set("api_key", key)
    const data = await tryJson<{ episodes?: { season_number: number; episode_number: number; name?: string; overview?: string; air_date?: string }[] }>(url.toString())
    for (const e of data?.episodes ?? []) {
      episodes.push({ season: e.season_number, episode: e.episode_number, name: e.name ?? "", overview: e.overview?.trim() || null, airDate: e.air_date || null })
    }
  }
  return { id: String(show.id), overview: show.overview?.trim() || null, episodes }
}

/**
 * A band's members from MusicBrainz (spec 017 research M1): one call with the band's id. `null` when the
 * lookup failed (try again next time); `person` for a solo artist.
 */
export async function musicbrainzMembers(mbid: string): Promise<{ person: boolean; members: ParsedMember[] } | null> {
  const data = await tryJson<MbArtistRels>(`https://musicbrainz.org/ws/2/artist/${encodeURIComponent(mbid)}?inc=artist-rels&fmt=json`)
  return data?.id ? parseMembers(data) : null
}

/**
 * Members' Wikidata items and portraits (P18), for all of a band's members in one query (research M2).
 * Sends only MusicBrainz ids. `null` when the lookup failed.
 */
export async function wikidataPortraits(mbids: string[]): Promise<Map<string, { wikidataId: string | null; file: string | null }> | null> {
  if (mbids.length === 0) return new Map()
  const url = `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(portraitsQuery(mbids))}`
  const data = await tryJson<Parameters<typeof parsePortraits>[0]>(url)
  return data ? parsePortraits(data) : null
}

/**
 * The free-licence lead photo of each member's Wikipedia article, for members whose Wikidata item has no
 * image (research M15). Sends Wikidata ids, then article titles (the members' names) to Wikipedia; English
 * first, then up to two other languages. Wikidata id → file name, or null when no article has one.
 * `null` when the Wikidata lookup failed.
 */
export async function wikipediaLeadImages(wikidataIds: string[]): Promise<Map<string, string | null> | null> {
  const ids = wikidataIds.filter((id) => /^Q\d+$/.test(id))
  const sites = new Map<string, [string, string][]>()
  for (let i = 0; i < ids.length; i += 50) {
    const batch = ids.slice(i, i + 50)
    const data = await tryJson<Parameters<typeof parseSitelinks>[0]>(`https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${batch.join("|")}&props=sitelinks&format=json`)
    if (!data) return null
    for (const [id, links] of parseSitelinks(data, batch)) sites.set(id, links)
  }
  const out = new Map<string, string | null>(ids.map((id) => [id, null]))
  // Round n asks each still-unanswered member's n-th article, a language at a time, 50 titles a request.
  for (let round = 0; round < 3; round++) {
    const byLang = new Map<string, { id: string; title: string }[]>()
    for (const [id, links] of sites) {
      if (out.get(id) || !links[round]) continue
      const [lang, title] = links[round]
      byLang.set(lang, [...(byLang.get(lang) ?? []), { id, title }])
    }
    for (const [lang, asks] of byLang) {
      if (!/^[a-z-]{2,20}$/.test(lang)) continue
      for (let i = 0; i < asks.length; i += 50) {
        const batch = asks.slice(i, i + 50)
        const titles = batch.map((a) => a.title)
        const data = await tryJson<Parameters<typeof parsePageImages>[0]>(
          `https://${lang}.wikipedia.org/w/api.php?action=query&prop=pageimages&piprop=name&pilicense=free&redirects=1&format=json&titles=${encodeURIComponent(titles.join("|"))}`,
        )
        if (!data) continue
        const images = parsePageImages(data, titles)
        for (const a of batch) if (images.get(a.title)) out.set(a.id, images.get(a.title)!)
      }
    }
  }
  return out
}
