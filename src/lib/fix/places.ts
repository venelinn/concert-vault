// What Concert Vault knows about places, for suggesting a concert's city (Stats → Suggested details).
// Local only: a short list of well-known venues and festivals, and of cities a title may name.

/** Well-known venues and festivals, and the city they are in. Checked before anything else. */
export const KNOWN_PLACES: readonly { match: RegExp; city: string }[] = [
  { match: /\broyal albert hall\b/i, city: "London" },
  { match: /\bwembley\b/i, city: "London" },
  { match: /\bhammersmith\b/i, city: "London" },
  { match: /\bearls? court\b/i, city: "London" },
  { match: /\bhyde park\b/i, city: "London" },
  // "The O2" is London's; other cities have an "O2 Arena" too (Prague), so that name alone isn't enough.
  { match: /\bat the o2\b(?!\s+arena)/i, city: "London" },
  { match: /\bkenwood house\b/i, city: "London" },
  { match: /\bmadison square garden\b/i, city: "New York" },
  { match: /\bradio city music hall\b/i, city: "New York" },
  { match: /\bbeacon theat(?:re|er)\b/i, city: "New York" },
  { match: /\bcarnegie hall\b/i, city: "New York" },
  { match: /\bapollo theat(?:re|er)\b.*\bharlem\b|\bharlem\b.*\bapollo\b/i, city: "New York" },
  { match: /\bmontreux\b/i, city: "Montreux" },
  { match: /\brock am ring\b|\bn[uü]rburgring\b/i, city: "Nürburg" },
  { match: /\bwacken\b/i, city: "Wacken" },
  { match: /\brock in rio,? (?:madrid)\b|\brock in rio madrid\b/i, city: "Madrid" },
  { match: /\brock in rio,? (?:lisboa|lisbon)\b/i, city: "Lisbon" },
  { match: /\brock in rio\b/i, city: "Rio de Janeiro" },
  { match: /\bbudokan\b/i, city: "Tokyo" },
  { match: /\btokyo dome\b/i, city: "Tokyo" },
  { match: /\bred rocks?\b/i, city: "Morrison" },
  { match: /\bziggo dome\b/i, city: "Amsterdam" },
  { match: /\bparadiso\b/i, city: "Amsterdam" },
  { match: /\bpompeii\b/i, city: "Pompeii" },
  { match: /\bcircus maximus\b/i, city: "Rome" },
  { match: /\bslane castle\b/i, city: "Slane" },
  { match: /\bbaloise session\b/i, city: "Basel" },
  { match: /\bjazz in marciac\b/i, city: "Marciac" },
  { match: /\bausti?n city limits\b/i, city: "Austin" },
  { match: /\bhollywood bowl\b/i, city: "Los Angeles" },
  { match: /\bgreek theat(?:re|er)\b/i, city: "Los Angeles" },
  { match: /\bjimmy kimmel\b/i, city: "Los Angeles" },
  { match: /\bfillmore\b/i, city: "San Francisco" },
  { match: /\bl['’]?olympia\b|\bolympia,? paris\b/i, city: "Paris" },
  { match: /\bpalais garnier\b/i, city: "Paris" },
  { match: /\bstade de france\b/i, city: "Saint-Denis" },
  { match: /\bmaracan[aã]\b/i, city: "Rio de Janeiro" },
  { match: /\briver plate\b/i, city: "Buenos Aires" },
  { match: /\barena di verona\b/i, city: "Verona" },
  { match: /\bglastonbury\b/i, city: "Pilton" },
  { match: /\bdonington\b|\bdownload festival\b/i, city: "Castle Donington" },
  { match: /\bsweden rock\b/i, city: "Sölvesborg" },
  { match: /\bhellfest\b/i, city: "Clisson" },
  { match: /\bgraspop\b/i, city: "Dessel" },
  { match: /\bjazzopen\b|\bjazz open stuttgart\b|\bstuttgart jazz open\b/i, city: "Stuttgart" },
  { match: /\bclimate pledge arena\b/i, city: "Seattle" },
  { match: /\blondon palladium\b/i, city: "London" },
  { match: /\bbrixton academy\b/i, city: "London" },
  { match: /\broundhouse\b/i, city: "London" },
  { match: /\bmaida vale\b/i, city: "London" },
  { match: /\btroxy\b/i, city: "London" },
  { match: /\bfountain studios\b/i, city: "London" },
  { match: /\bitunes festival\b/i, city: "London" },
  { match: /\bprince['’]?s trust rock gala\b/i, city: "London" },
  { match: /\broseland\b|\bnyc\b/i, city: "New York" },
  { match: /\bcentral park\b/i, city: "New York" },
  { match: /\bhollywood palladium\b/i, city: "Los Angeles" },
  { match: /\bthe roxy\b|\broxy theat(?:re|er)\b/i, city: "Los Angeles" },
  { match: /\bgibson amphitheat(?:re|er)\b/i, city: "Los Angeles" },
  { match: /\bchase center\b/i, city: "San Francisco" },
  { match: /\bat&t stadium\b/i, city: "Arlington" },
  { match: /\bplanet hollywood\b/i, city: "Las Vegas" },
  { match: /\bfull throttle saloon\b/i, city: "Sturgis" },
  { match: /\brocklahoma\b/i, city: "Pryor" },
  { match: /\bnorth sea jazz\b/i, city: "Rotterdam" },
  { match: /\bleverkusener jazztage\b/i, city: "Leverkusen" },
  { match: /\bjazz [aà] vienne\b/i, city: "Vienne" },
  { match: /\bjazz [aà] la villette\b/i, city: "Paris" },
  { match: /\bestival jazz\b/i, city: "Lugano" },
  { match: /\bburghausen\b/i, city: "Burghausen" },
  { match: /\bknebworth\b/i, city: "Knebworth" },
  { match: /\bmilton keynes\b/i, city: "Milton Keynes" },
  { match: /\bboerderij\b/i, city: "Zoetermeer" },
  { match: /\balcatraz festival\b/i, city: "Kortrijk" },
  { match: /\bmaquinaria festival\b/i, city: "Santiago" },
  { match: /\blollapalooza argentina\b/i, city: "Buenos Aires" },
  { match: /\blollapalooza bra[sz]il\b/i, city: "São Paulo" },
  { match: /\bteatro gran rex\b/i, city: "Buenos Aires" },
  { match: /\barena armee(?:c|ts)\b|\bармеец\b/i, city: "Sofia" },
  { match: /\bciudad deportiva\b/i, city: "Havana" },
  { match: /\bciudad de m[eé]xico\b/i, city: "Mexico City" },
  { match: /\brock montreal\b/i, city: "Montreal" },
  { match: /\bvegas\b/i, city: "Las Vegas" },
  { match: /\bhard rock (?:hotel|casino)\b.*\blas vegas\b|\blas vegas\b.*\bhard rock\b/i, city: "Las Vegas" },
]

/** Cities a title or file name may name ("Live in Basel", "One Night in Milan"). */
const CITIES = [
  "Amsterdam", "Antwerp", "Athens", "Atlanta", "Auckland", "Austin", "Barcelona", "Basel", "Belgrade", "Berlin",
  "Birmingham", "Bologna", "Bonn", "Boston", "Brussels", "Bucharest", "Budapest", "Buenos Aires", "Cairo", "Cape Town",
  "Chicago", "Cologne", "Copenhagen", "Dallas", "Delhi", "Denver", "Detroit", "Dortmund", "Dresden", "Dublin",
  "Edinburgh", "Florence", "Frankfurt", "Gdansk", "Geneva", "Glasgow", "Gothenburg", "Hamburg", "Helsinki", "Hollywood",
  "Hong Kong", "Houston", "Istanbul", "Jakarta", "Johannesburg", "Kraków", "Krakow", "Las Vegas", "Leeds", "Leipzig",
  "Lisbon", "Liverpool", "London", "Los Angeles", "Lyon", "Madrid", "Manchester", "Marseille", "Melbourne", "Memphis",
  "Mexico City", "Miami", "Milan", "Milton Keynes", "Quebec City", "Utrecht", "Lugano", "Plovdiv", "Wroclaw", "Tallinn", "Minneapolis", "Montreal", "Moscow", "Mumbai", "Munich", "Nashville", "Naples",
  "New Orleans", "New York", "Oberhausen", "Osaka", "Oslo", "Paris", "Philadelphia", "Phoenix", "Pittsburgh", "Prague",
  "Rio de Janeiro", "Rome", "Rotterdam", "Saint Petersburg", "San Diego", "San Francisco", "Santiago", "São Paulo",
  "Sao Paulo", "Seattle", "Seoul", "Sheffield", "Singapore", "Sofia", "Stockholm", "Stuttgart", "Sydney", "Tel Aviv",
  "Tokyo", "Toronto", "Vancouver", "Venice", "Verona", "Vienna", "Warsaw", "Washington", "Wellington", "Zagreb", "Zurich",
]

/** Names that look like a city in "at …, X" or "X's …" but are a country, state or region. */
const NOT_CITIES = new Set(
  [
    "America", "Argentina", "Australia", "Austria", "Belgium", "Brazil", "Bulgaria", "California", "Canada", "Chile",
    "Colorado", "Czech Republic", "Denmark", "England", "Europe", "Finland", "Florida", "France", "Germany", "Greece",
    "Holland", "Hungary", "Ireland", "Italy", "Japan", "Mexico", "Netherlands", "Norway", "Poland", "Portugal",
    "Russia", "Scotland", "Spain", "Sweden", "Switzerland", "Texas", "Tennessee", "UK", "USA", "US", "Wales", "Live",
    "The", "Night", "Concert", "Tour", "Show", "Festival", "MTV", "BBC", "Sicily", "Cuba", "Estonia", "Colombia",
    "New Jersey", "Ohio", "Quebec", "Ontario", "Washington State", "Asia", "Africa", "South America", "Scandinavia",
  ].map((n) => n.toLowerCase()),
)

/** Parts of a city that people name on their own; the concert's city is the whole city. */
const PART_OF: Record<string, string> = { Manhattan: "New York", Brooklyn: "New York", Harlem: "New York", Wembley: "London", Hackney: "London" }

const KNOWN = new Map(CITIES.map((c) => [c.toLowerCase(), c]))
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+")
// Not "at the Toronto …": that is usually an event named after the city (a film festival).
const CITY_RE = new RegExp(`\\b(?:in|at|from)\\s+(${CITIES.map(escape).join("|")})\\b`, "i")
const CITY_COMMA = new RegExp(`(?:^|[,(–-]\\s*)(${CITIES.map(escape).join("|")})\\s*(?:,|\\)|$)`, "i")

/** The city a well-known venue or festival is in, with the words that matched. */
export function knownPlaceCity(text: string): { city: string; evidence: string } | null {
  for (const p of KNOWN_PLACES) {
    const m = p.match.exec(text)
    if (m) return { city: p.city, evidence: m[0].trim() }
  }
  return null
}

/** A known city named in the text: "Live in Basel", "One Night in Milan", "Ziggo Dome, Amsterdam". */
export function namedCity(text: string): { city: string; evidence: string } | null {
  const m = CITY_RE.exec(text) ?? CITY_COMMA.exec(text)
  if (!m) return null
  return { city: KNOWN.get(m[1].replace(/\s+/g, " ").toLowerCase()) ?? m[1], evidence: m[0].replace(/^[,(–-]\s*/, "").replace(/[,)]$/, "").trim() }
}

/**
 * Cleans a city the venue reader found: the whole name when the text has it ("Angeles" → "Los Angeles",
 * "York" → "New York"), a district becomes its city, and countries, states and plain words are dropped.
 */
export function cleanCity(city: string, text: string): string | null {
  let name = city.trim()
  const before = new RegExp(`\\b([A-Z][\\w-]*\\s+)${escape(name)}\\b`).exec(text)
  if (before && KNOWN.has(`${before[1]}${name}`.replace(/\s+/g, " ").toLowerCase())) name = `${before[1].trim()} ${name}`
  name = PART_OF[name] ?? KNOWN.get(name.toLowerCase()) ?? name
  if (NOT_CITIES.has(name.toLowerCase()) || name.length < 3) return null
  return name
}

/** Countries, US states (names and postal codes) and provinces that follow a city: "Balingen, Germany". */
const REGIONS = [
  "Argentina", "Australia", "Austria", "Belgium", "Brazil", "Bulgaria", "Canada", "Chile", "Colombia", "Croatia", "Cuba",
  "Czech Republic", "Czechia", "Denmark", "England", "Estonia", "Finland", "France", "Germany", "Greece", "Holland",
  "Hungary", "Ireland", "Italy", "Japan", "Malta", "Mexico", "Netherlands", "Norway", "Poland", "Portugal", "Romania",
  "Russia", "Scotland", "Serbia", "Spain", "Sweden", "Switzerland", "UK", "USA", "Wales",
  "Alabama", "Arizona", "California", "Colorado", "Florida", "Georgia", "Illinois", "Massachusetts", "Michigan",
  "Minnesota", "Nevada", "New Jersey", "New York", "Ohio", "Oklahoma", "Oregon", "Pennsylvania", "Tennessee", "Texas",
  "Washington", "Quebec", "Ontario", "British Columbia",
  "AZ", "CA", "CO", "FL", "GA", "IL", "MA", "MI", "MN", "NJ", "NV", "NY", "OH", "OK", "OR", "PA", "TN", "TX", "WA",
]
const WORD = "[A-ZÀ-Þ][\\p{L}'’.-]*"
// "City, Country" or "City -Country"; not "Artist - Title" (a dash with spaces on both sides).
const REGION_RE = new RegExp(`(${WORD}(?:\\s+(?:de\\s+)?${WORD}){0,2})\\s*(?:,\\s*|\\s-(?!\\s))(${REGIONS.map(escape).join("|")})\\b`, "u")
/** Words that start a name but aren't part of the city ("Live Yokohama -Japan"). */
const LEAD = /^(?:live|at|in|from|concert|festival|show|tour)\s+/i
const VENUE_HINT = /\b(?:arena|stadium|theat(?:re|er)|hall|club|centre|center|studios?|dome|bowl|park|square|festival|tour|amphitheat(?:re|er))\b/i

/** "Balingen, Germany", "Del Mar, CA", "Plovdiv, Bulgaria", "Live Yokohama -Japan": the name before a country or state. */
export function regionCity(text: string): { city: string; evidence: string } | null {
  const m = REGION_RE.exec(text)
  if (!m) return null
  let name = m[1]
  while (LEAD.test(name)) name = name.replace(LEAD, "")
  // "Hartwall Arena, Finland" names a venue, not a city.
  if (!name || VENUE_HINT.test(name)) return null
  const city = cleanCity(name, text)
  return city ? { city, evidence: m[0].trim() } : null
}

/** "Live in Costa Mesa", "Made In Stoke", "One Night in Wroclaw": a name after "in" in a title or file name. */
export function liveInCity(text: string): { city: string; evidence: string } | null {
  const m = new RegExp(`\\b(?:live|made|recorded)\\s+in\\s+(${WORD}(?:\\s+${WORD})?)`, "iu").exec(text)
  if (!m || !/^[A-ZÀ-Þ]/.test(m[1])) return null
  const city = cleanCity(m[1].split(/\s+/).filter((w) => !/^(?:part|night|live|the|and)$/i.test(w)).join(" "), text)
  return city && !REGIONS.some((r) => r.toLowerCase() === city.toLowerCase()) ? { city, evidence: m[0].trim() } : null
}

/** "the London Palladium", "London's Hackney Empire", "Sydney Entertainment Centre", "the Los Angeles shows". */
const VENUE_AFTER =
  "Theatre|Theater|Hall|Arena|Garden|Stadium|Center|Centre|Club|Opera House|Apollo|Palladium|Forum|Hippodrome|Empire|Academy|Dome|Ballroom|Palace|Pavilion|Auditorium|Coliseum|Jam|Sessions?|shows?|concerts?|gigs?"
const CITY_VENUE = new RegExp(`\\b(${CITIES.map(escape).join("|")})(?:['’]s)?\\s+(?:(?!International\\b|Film\\b)[A-Z][\\w&]*\\s+){0,2}(?:${VENUE_AFTER})\\b`)
export function cityBeforeVenue(text: string): { city: string; evidence: string } | null {
  const m = CITY_VENUE.exec(text)
  return m ? { city: KNOWN.get(m[1].replace(/\s+/g, " ").toLowerCase()) ?? m[1], evidence: m[0].trim() } : null
}
