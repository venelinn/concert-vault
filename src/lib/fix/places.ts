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
  "Mexico City", "Miami", "Milan", "Minneapolis", "Montreal", "Moscow", "Mumbai", "Munich", "Nashville", "Naples",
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
    "The", "Night", "Concert", "Tour", "Show", "Festival", "MTV", "BBC",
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
