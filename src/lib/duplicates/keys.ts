// Derived keys for artists and duplicate groups (research R10, data-model.md).

import { isFullDate } from "../parse/date.ts"
import { normalizeText } from "../search/normalize.ts"

/** data-model.md `concert.artist_key` / `artist_lookup.artist_key`: normalized artist, null when unknown. */
export function artistKey(artist: string | null | undefined): string | null {
  if (!artist) return null
  const key = normalizeText(artist)
  return key.length > 0 ? key : null
}

/** data-model.md `concert.dup_key`: artist key + "|" + full date, else null (FR-023). */
export function dupKey(key: string | null, date: string | null | undefined): string | null {
  if (!key || !isFullDate(date)) return null
  return `${key}|${date}`
}

export type Member = { sourceId: string; relPath: string }

/** data-model.md `duplicate_dismissal.members_signature`: sorted `sourceId:relPath` lines. */
export function membersSignature(members: Member[]): string {
  return members
    .map((m) => `${m.sourceId}:${m.relPath}`)
    .sort()
    .join("\n")
}
