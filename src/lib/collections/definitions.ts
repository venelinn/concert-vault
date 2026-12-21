// Collections (spec 012): what the app knows how to build. Series need the owner's yes per concert
// (suggested from names and TMDb details); festivals and venues are matched on a tidied key; decades and
// documentaries come straight from the catalog. A collection needs MIN_CONCERTS to exist.

export type Category = "documentary" | "series" | "festival" | "venue" | "decade"

export const MIN_CONCERTS = 3

/** Shown until the owner says otherwise (spec 012 decisions). */
export const STARTERS = ["documentary", "series-mtv-unplugged", "series-classic-albums"]

export type SeriesDef = {
  slug: string
  name: string
  /** Lower-case phrases in the title or folder name that suggest it. */
  phrases: string[]
  /** Phrases that rule a name match out ("Almost Unplugged" is not the MTV series). */
  not?: string[]
  /** TMDb keywords and studios (lower case) that suggest it. */
  keywords?: string[]
  studios?: string[]
  /** The studio makes only this series, so it's enough on its own. */
  studioAlone?: boolean
}

export const SERIES: SeriesDef[] = [
  { slug: "mtv-unplugged", name: "MTV Unplugged", phrases: ["unplugged"], not: ["almost unplugged"], keywords: ["mtv unplugged"], studios: ["mtv"] },
  { slug: "classic-albums", name: "Classic Albums", phrases: ["classic albums"], keywords: ["classic albums"], studios: ["isis productions"], studioAlone: true },
  { slug: "vh1-storytellers", name: "VH1 Storytellers", phrases: ["storytellers"] },
  { slug: "rockpalast", name: "Rockpalast", phrases: ["rockpalast"], keywords: ["rockpalast"] },
  { slug: "austin-city-limits", name: "Austin City Limits", phrases: ["austin city limits"], keywords: ["austin city limits"] },
  { slug: "soundstage", name: "Soundstage", phrases: ["soundstage"], keywords: ["soundstage"] },
  { slug: "live-from-abbey-road", name: "Live from Abbey Road", phrases: ["live from abbey road"] },
  { slug: "later-with-jools-holland", name: "Later… with Jools Holland", phrases: ["jools holland"] },
]

/**
 * TMDb tags many concert films "Documentary" too (Live at Pompeii, The Wall). A Documentary suggestion
 * needs one of these keywords and none of the concert ones.
 */
export const DOCUMENTARY_KEYWORDS = ["music documentary", "behind the scenes", "interview", "celebrity interview", "recording studio", "recording session", "recording", "biography", "portrait of an artist", "making of", "rockumentary"]
export const CONCERT_KEYWORDS = ["concert", "concert film", "live concert", "live performance", "music concert", "concert footage", "rock concert", "live music", "music tour", "farewell concert", "benefit concert", "awards show"]

export type PlaceDef = { slug: string; name: string; phrases: string[] }

export const FESTIVALS: PlaceDef[] = [
  { slug: "rock-am-ring", name: "Rock am Ring", phrases: ["rock am ring"] },
  { slug: "rock-in-rio", name: "Rock in Rio", phrases: ["rock in rio"] },
  { slug: "montreux-jazz-festival", name: "Montreux Jazz Festival", phrases: ["montreux"] },
  { slug: "wacken", name: "Wacken Open Air", phrases: ["wacken"] },
  { slug: "download", name: "Download Festival", phrases: ["download festival"] },
  { slug: "glastonbury", name: "Glastonbury", phrases: ["glastonbury"] },
  { slug: "hellfest", name: "Hellfest", phrases: ["hellfest"] },
  { slug: "roskilde", name: "Roskilde", phrases: ["roskilde"] },
  { slug: "graspop", name: "Graspop", phrases: ["graspop"] },
  { slug: "sweden-rock", name: "Sweden Rock", phrases: ["sweden rock"] },
  { slug: "monsters-of-rock", name: "Monsters of Rock", phrases: ["monsters of rock"] },
  { slug: "crossroads", name: "Crossroads Guitar Festival", phrases: ["crossroads guitar festival", "crossroads festival", "crossroads"] },
  { slug: "live-aid", name: "Live Aid", phrases: ["live aid"] },
  { slug: "live-8", name: "Live 8", phrases: ["live 8"] },
  { slug: "woodstock", name: "Woodstock", phrases: ["woodstock"] },
  { slug: "farm-aid", name: "Farm Aid", phrases: ["farm aid"] },
]

export const VENUES: PlaceDef[] = [
  { slug: "royal-albert-hall", name: "Royal Albert Hall", phrases: ["royal albert hall"] },
  { slug: "wembley", name: "Wembley", phrases: ["wembley"] },
  { slug: "budokan", name: "Budokan", phrases: ["budokan"] },
  { slug: "madison-square-garden", name: "Madison Square Garden", phrases: ["madison square garden"] },
  { slug: "red-rocks", name: "Red Rocks", phrases: ["red rocks"] },
  { slug: "hammersmith-odeon", name: "Hammersmith Odeon", phrases: ["hammersmith odeon", "hammersmith apollo"] },
  { slug: "ronnie-scotts", name: "Ronnie Scott's", phrases: ["ronnie scott"] },
]

/** Lower case, accents and punctuation gone, one space: "Live @ Rock In Rio" → "live rock in rio". */
export function tidy(text: string | null | undefined): string {
  return (text ?? "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
}

/** True when `phrase` appears in `text` as whole words (both tidied). */
export function hasPhrase(text: string, phrase: string): boolean {
  const p = tidy(phrase)
  return p.length > 0 && ` ${text} `.includes(` ${p} `)
}
