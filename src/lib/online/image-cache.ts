// Online images downloaded for the Fix modal's previews, kept briefly in memory (newest 40) so the
// preview thumbnail and the size check (fanart.tv gives no sizes) share one download. In-flight
// downloads are shared too. Nothing is written to disk.

import { getImage } from "./http.ts"

const MAX_ENTRIES = 40
const g = globalThis as unknown as { __cvImageCache?: Map<string, Promise<Uint8Array | null>> }
const cache = (g.__cvImageCache ??= new Map())

/** The image at `url`, downloaded once while it stays among the most recent. */
export function cachedImage(url: string): Promise<Uint8Array | null> {
  const hit = cache.get(url)
  if (hit) {
    // Most recently used last.
    cache.delete(url)
    cache.set(url, hit)
    return hit
  }
  const pending = getImage(url).then(
    (bytes) => {
      if (!bytes) cache.delete(url)
      return bytes
    },
    (error: unknown) => {
      cache.delete(url)
      throw error
    },
  )
  cache.set(url, pending)
  while (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value as string)
  return pending
}
