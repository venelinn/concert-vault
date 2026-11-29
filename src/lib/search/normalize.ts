// Text normalization shared by search, sort and duplicate keys (research R5, R10).

/** Lowercase, strip accents (NFD + combining marks), trim and collapse whitespace. */
export function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
}

const LEADING_ARTICLE = /^(the|a|an)\s+/i

/** Splits a leading English article off a name, for dimmed display (FR-015). */
export function splitArticle(name: string): { article: string | null; rest: string } {
  const match = name.match(LEADING_ARTICLE)
  if (!match || match[0].length >= name.length) return { article: null, rest: name }
  return { article: name.slice(0, match[0].length).trimEnd(), rest: name.slice(match[0].length) }
}

/** Artist sort key: normalized, ignoring a leading "the", "a" or "an" (data-model.md `concert.sort_artist`). */
export function sortKeyArtist(name: string | null): string | null {
  if (!name || !name.trim()) return null
  return normalizeText(splitArticle(name.trim()).rest)
}
