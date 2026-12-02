// Friend picks (spec 004): the list a friend keeps in their own browser on the published copy.
// Pure functions only; the browser store lives in src/components/PicksProvider.

export const PICKS_KEY = "cv-picks-v1"
export const PICKS_NAME_KEY = "cv-picks-name"
export const MAX_PICKS = 100
export const MAX_NAME = 60
export const MAX_NOTE = 1000

/** data-model.md "Pick". */
export type Pick = { id: string; title: string; bytes: number; added: string }

/** Reads the stored JSON; anything unexpected is an empty list (never throws). */
export function parsePicks(raw: string | null): Pick[] {
  if (!raw) return []
  try {
    const data = JSON.parse(raw) as { v?: unknown; picks?: unknown }
    if (data?.v !== 1 || !Array.isArray(data.picks)) return []
    const seen = new Set<string>()
    const out: Pick[] = []
    for (const p of data.picks as Partial<Pick>[]) {
      if (!p || typeof p.id !== "string" || typeof p.title !== "string" || seen.has(p.id)) continue
      seen.add(p.id)
      out.push({ id: p.id, title: p.title, bytes: typeof p.bytes === "number" && p.bytes > 0 ? p.bytes : 0, added: typeof p.added === "string" ? p.added : "" })
      if (out.length === MAX_PICKS) break
    }
    return out
  } catch {
    return []
  }
}

export function serializePicks(picks: Pick[]): string {
  return JSON.stringify({ v: 1, picks })
}

/** Newest first; adding a concert already on the list, or past the limit, changes nothing. */
export function addPick(picks: Pick[], pick: Pick): Pick[] {
  if (picks.some((p) => p.id === pick.id) || picks.length >= MAX_PICKS) return picks
  return [pick, ...picks]
}

export function removePick(picks: Pick[], id: string): Pick[] {
  return picks.filter((p) => p.id !== id)
}

export function totalBytes(picks: Pick[]): number {
  return picks.reduce((sum, p) => sum + p.bytes, 0)
}

/** "38.2 GB" / "1.4 TB"; unknown size "—". */
export function formatSize(bytes: number): string {
  if (bytes <= 0) return "—"
  const units = ["B", "KB", "MB", "GB", "TB"]
  let v = bytes
  let i = 0
  while (v >= 1000 && i < units.length - 1) {
    v /= 1000
    i++
  }
  return `${i >= 3 ? v.toFixed(1) : Math.round(v)} ${units[i]}`
}
