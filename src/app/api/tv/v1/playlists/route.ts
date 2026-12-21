import { getDb } from "@/lib/db/connection"
import { tvPlaylists } from "@/lib/tv/playlists"
import { apiJson, requireDevice } from "../_lib/respond"

export const dynamic = "force-dynamic"

// GET /playlists (spec 011, contracts/tv-api.md): Most played songs (when there's history), then the
// owner's playlists, most recently changed first, each with its items in order.
export async function GET(request: Request) {
  const denied = requireDevice(request)
  if (denied) return denied
  return apiJson({ playlists: tvPlaylists(getDb()) })
}
