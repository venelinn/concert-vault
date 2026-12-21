import { revalidatePath } from "next/cache"
import { getDb } from "@/lib/db/connection"
import { applyPlaylistRecord, getPlaylist, parsePlaylistRecord } from "@/lib/db/playlists"
import { apiError, apiJson, requireDevice, UUID_RE } from "../../_lib/respond"

export const dynamic = "force-dynamic"

type Params = { params: Promise<{ id: string }> }

// PUT /playlists/:id (spec 011, contracts/tv-api.md): the whole playlist as the TV now has it, or its
// deletion (`deletedAt`). Newest wins against the Mac's own last change. Answers the playlist as the
// Mac now has it (null when deleted) and whether the TV's copy was taken.
export async function PUT(request: Request, { params }: Params) {
  const denied = requireDevice(request)
  if (denied) return denied
  const { id } = await params
  if (!UUID_RE.test(id)) return apiError("notFound")
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return apiError("invalidRequest")
  }
  const rec = parsePlaylistRecord(body)
  if (!rec || rec.id !== id.toLowerCase()) return apiError("invalidRequest")
  const db = getDb()
  const applied = applyPlaylistRecord(db, rec)
  if (applied) revalidatePath("/", "layout")
  return apiJson({ applied, playlist: getPlaylist(db, rec.id) })
}
