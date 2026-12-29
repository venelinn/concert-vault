// Derived keys for artists and duplicate groups (research R10, data-model.md).

import { isFullDate } from "../parse/date.ts"
import { normalizeText } from "../search/normalize.ts"
import { VARIOUS_KEY } from "../various.ts"

/** data-model.md `concert.artist_key` / `artist_lookup.artist_key`: normalized artist, null when unknown. */
export function artistKey(artist: string | null | undefined): string | null {
  if (!artist) return null
  const key = normalizeText(artist)
  return key.length > 0 ? key : null
}

/**
 * data-model.md `concert.dup_key`: artist key + "|" + full date, else null (FR-023). "Various Artists"
 * also needs the same show: two episodes of a series aired on one day are not copies of each other.
 */
export function dupKey(key: string | null, date: string | null | undefined, show?: string | null): string | null {
  if (!key || !isFullDate(date)) return null
  if (key !== VARIOUS_KEY) return `${key}|${date}`
  const showKey = normalizeText(show ?? "")
  return showKey ? `${key}|${date}|${showKey}` : null
}

export type Member = { sourceId: string; relPath: string }

/** data-model.md `duplicate_dismissal.members_signature`: sorted `sourceId:relPath` lines. */
export function membersSignature(members: Member[]): string {
  return members
    .map((m) => `${m.sourceId}:${m.relPath}`)
    .sort()
    .join("\n")
}
