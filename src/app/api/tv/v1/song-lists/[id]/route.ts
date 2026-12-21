import { revalidatePath } from "next/cache"
import { applySongList, getSongList } from "@/lib/collections/repo"
import { parseSongListRecord } from "@/lib/collections/song-lists"
import { getDb } from "@/lib/db/connection"
import { apiError, apiJson, requireDevice } from "../../_lib/respond"

export const dynamic = "force-dynamic"

type Params = { params: Promise<{ id: string }> }

// PUT /song-lists/:id (spec 012 phase 2, contracts/tv-api.md): a song list saved from a song search on
// the TV ({ id, kind, value, name, updatedAt }), or its deletion (`deletedAt`). Newest wins. Answers
// whether it was taken and the list as the Mac now has it (null when deleted).
export async function PUT(request: Request, { params }: Params) {
  const denied = requireDevice(request)
  if (denied) return denied
  const { id } = await params
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return apiError("invalidRequest")
  }
  const rec = parseSongListRecord(body)
  if (!rec || rec.id !== id) return apiError("invalidRequest")
  const db = getDb()
  const applied = applySongList(db, rec)
  if (applied) revalidatePath("/", "layout")
  return apiJson({ applied, songList: getSongList(db, rec.id) })
}
