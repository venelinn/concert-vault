// Reading MusicBrainz and Wikidata answers into band members (spec 017 research M1–M3). Pure: the network
// calls are in src/lib/online/providers.ts.

import type { Span } from "./lineup.ts"

type MbRelation = {
  type: string
  direction?: string
  begin?: string | null
  end?: string | null
  ended?: boolean
  attributes?: string[]
  artist?: { id: string; name: string; type?: string | null }
}

export type MbArtistRels = { id?: string; type?: string | null; relations?: MbRelation[] }

/** MusicBrainz instrument names that read oddly in a credit line ("membranophone" is its word for drums). */
const ROLE_LABEL: Record<string, string> = {
  membranophone: "drums",
  "guitar family": "guitar",
  "drums (drum set)": "drums",
  "drum set": "drums",
  vocal: "vocals",
  "other vocals": "vocals",
  "electric bass guitar": "bass guitar",
  "bass": "bass guitar",
}

export type ParsedMember = { musicbrainzId: string; name: string; roles: string[]; founder: boolean; spans: Span[] }

/**
 * The band's members from `artist/<mbid>?inc=artist-rels`: "member of band" relations pointing at the
 * band (direction backward). A person's several stretches become one member with several spans.
 * `person` is true for a solo artist (no members, FR-006).
 */
export function parseMembers(data: MbArtistRels): { person: boolean; members: ParsedMember[] } {
  if (data.type === "Person") return { person: true, members: [] }
  const byId = new Map<string, ParsedMember>()
  for (const r of data.relations ?? []) {
    if (r.type !== "member of band" || r.direction !== "backward" || !r.artist?.id) continue
    // Members are people: MusicBrainz sometimes lists a group as a member ("Paul Rodgers and Company").
    if (r.artist.type && r.artist.type !== "Person") continue
    const m = byId.get(r.artist.id) ?? { musicbrainzId: r.artist.id, name: r.artist.name, roles: [], founder: false, spans: [] }
    for (const a of r.attributes ?? []) {
      if (a === "original") m.founder = true
      else {
        const role = ROLE_LABEL[a] ?? a
        if (!m.roles.includes(role)) m.roles.push(role)
      }
    }
    m.spans.push({ begin: r.begin || null, end: r.end || null, ended: Boolean(r.ended) || Boolean(r.end) })
    byId.set(r.artist.id, m)
  }
  for (const m of byId.values()) m.spans.sort((a, b) => (a.begin ?? "").localeCompare(b.begin ?? ""))
  return { person: false, members: [...byId.values()] }
}

type SparqlResults = { results?: { bindings?: { mb?: { value: string }; item?: { value: string }; img?: { value: string } }[] } }

/**
 * Wikidata's answer to "which item has this MusicBrainz id (P434), and its image (P18)": MBID → the item id
 * and the decoded Commons file name. P18 comes as `http://commons.wikimedia.org/wiki/Special:FilePath/<name>`.
 */
export function parsePortraits(data: SparqlResults): Map<string, { wikidataId: string | null; file: string | null }> {
  const out = new Map<string, { wikidataId: string | null; file: string | null }>()
  for (const b of data.results?.bindings ?? []) {
    const mbid = b.mb?.value
    if (!mbid) continue
    const wikidataId = b.item?.value.split("/").pop() ?? null
    let file: string | null = null
    const img = b.img?.value
    if (img) {
      try {
        file = decodeURIComponent(img.split("/Special:FilePath/")[1] ?? "") || null
      } catch {
        file = null
      }
    }
    const known = out.get(mbid)
    if (!known || (!known.file && file)) out.set(mbid, { wikidataId, file })
  }
  return out
}

/** A 500 px Commons thumbnail of a file (a standard thumbnail step, research M3). */
export function commonsThumbUrl(file: string): string {
  return `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=500`
}

/** The SPARQL query mapping MusicBrainz ids to Wikidata items and their image. Ids are checked UUIDs. */
export function portraitsQuery(mbids: string[]): string {
  const ids = mbids.filter((id) => /^[0-9a-f-]{36}$/.test(id)).map((id) => `"${id}"`)
  return `SELECT ?mb ?item ?img WHERE { VALUES ?mb { ${ids.join(" ")} } ?item wdt:P434 ?mb . OPTIONAL { ?item wdt:P18 ?img } }`
}

// ---------- Where a member's photo comes from (band_member.photo_source) ----------
//   "<Commons file>"            Wikidata P18 (research M2)
//   "wikipedia:<Commons file>"  the lead photo of the member's Wikipedia article (M15), free licence only
//   "wikipedia:"                Wikipedia was asked and had none (not asked again until "Update photos")
//   "manual"                    the owner's own upload (Member photos, M16)
//   "none"                      the owner removed the photo: initials, and no fetch brings one back

export const PHOTO_MANUAL = "manual"
export const PHOTO_REMOVED = "none"
export const WIKIPEDIA_PREFIX = "wikipedia:"

export type PhotoOrigin = "commons" | "wikipedia" | "manual" | "removed" | null

export function photoOrigin(source: string | null): PhotoOrigin {
  if (!source || source === WIKIPEDIA_PREFIX) return null
  if (source === PHOTO_MANUAL) return "manual"
  if (source === PHOTO_REMOVED) return "removed"
  return source.startsWith(WIKIPEDIA_PREFIX) ? "wikipedia" : "commons"
}

/** The owner's choice (an upload or a removal), which fetches never replace. */
export function isOwnerChoice(source: string | null | undefined): boolean {
  return source === PHOTO_MANUAL || source === PHOTO_REMOVED
}

/** The Commons file to download for a source, or null (nothing to download). */
export function downloadFile(source: string | null): string | null {
  const origin = photoOrigin(source)
  if (origin === "commons") return source
  if (origin === "wikipedia") return source!.slice(WIKIPEDIA_PREFIX.length) || null
  return null
}

const letters = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")

/**
 * Whether a Wikipedia lead photo is likely of this member: its file name carries the member's surname
 * (or their only name). An article's lead photo can show someone else ("Jeff Jones" → a photo of the
 * band's singer), so a photo without the name as a whole word is left out (M15).
 */
export function fileNamesMember(name: string, file: string): boolean {
  const words = name.replace(/[“”"'‘’(].*?[“”"'‘’)]/g, " ").split(/[\s\-.]+/).map(letters).filter((w) => w.length >= 3 && w !== "jr" && w !== "sr")
  const wanted = words.length > 1 ? words.slice(1) : words
  // Whole words only: "Guns" must not match a band photo named "LAGuns_full_band".
  const fileWords = new Set(file.replace(/\.[a-z0-9]+$/i, "").split(/[^\p{L}\p{N}]+/u).map(letters))
  return wanted.some((w) => fileWords.has(w))
}

type WikidataSitelinks = { entities?: Record<string, { sitelinks?: Record<string, { title: string }> }> }

/** Each item's Wikipedia articles as [language, title], English first, then up to two others (M15). */
export function parseSitelinks(data: WikidataSitelinks, ids: string[]): Map<string, [string, string][]> {
  const out = new Map<string, [string, string][]>()
  for (const id of ids) {
    const links = Object.entries(data.entities?.[id]?.sitelinks ?? {})
      .filter(([site]) => /^[a-z_]+wiki$/.test(site) && !["commonswiki", "specieswiki", "metawiki", "wikidatawiki"].includes(site))
      .map(([site, l]): [string, string] => [site.replace(/wiki$/, "").replace(/_/g, "-"), l.title])
      .sort(([a], [b]) => (a === "en" ? -1 : b === "en" ? 1 : 0))
      .slice(0, 3)
    if (links.length) out.set(id, links)
  }
  return out
}

type PageImages = {
  query?: {
    normalized?: { from: string; to: string }[]
    redirects?: { from: string; to: string }[]
    pages?: Record<string, { title: string; pageimage?: string }>
  }
}

/** Wikipedia's `prop=pageimages` answer: requested title → its free lead image file (or null). */
export function parsePageImages(data: PageImages, titles: string[]): Map<string, string | null> {
  const hop = new Map<string, string>()
  for (const n of [...(data.query?.normalized ?? []), ...(data.query?.redirects ?? [])]) hop.set(n.from, n.to)
  const byTitle = new Map(Object.values(data.query?.pages ?? {}).map((p) => [p.title, p.pageimage ?? null]))
  const out = new Map<string, string | null>()
  for (const t of titles) {
    let at = t
    for (let i = 0; i < 3 && hop.has(at); i++) at = hop.get(at)!
    out.set(t, byTitle.get(at) ?? null)
  }
  return out
}
