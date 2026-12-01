// Serves a cached artwork file (research R11): used by the web app's /art/[id]/[size] and the TV
// API's /api/tv/v1/art/[id]/[size]. The URL carries a version, so responses are immutable.

import { readFile } from "node:fs/promises"
import { getDb } from "../db/connection.ts"
import { existingCachePath } from "./process.ts"
import { getArtwork } from "./repo.ts"

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export async function artworkResponse(id: string, size: string): Promise<Response> {
  if (!UUID_RE.test(id) || (size !== "sm" && size !== "lg")) return new Response(null, { status: 404 })
  const row = getArtwork(getDb(), id)
  if (!row) return new Response(null, { status: 404 })
  const file = existingCachePath(row.cache_key, size)
  if (!file) return new Response(null, { status: 404 })
  try {
    const body = await readFile(file)
    return new Response(new Uint8Array(body), {
      headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=31536000, immutable" },
    })
  } catch {
    return new Response(null, { status: 404 })
  }
}
