// Deterministic palette choice for generated posters: the same artist always gets the same colours (FR-033).
export const POSTER_PALETTE_SIZE = 12

export function paletteIndex(key: string | null): number {
  if (!key) return 7 // neutral grey pair for unknown artists
  let hash = 5381
  for (let i = 0; i < key.length; i++) hash = ((hash << 5) + hash + key.charCodeAt(i)) | 0
  return Math.abs(hash) % POSTER_PALETTE_SIZE
}
