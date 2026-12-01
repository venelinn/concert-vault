import { revalidatePath } from "next/cache"
import { getDb } from "@/lib/db/connection"
import { addToList, removeFromList } from "@/lib/db/watchlist"
import { apiError, requireDevice, UUID_RE } from "../../_lib/respond"

export const dynamic = "force-dynamic"

type Params = { params: Promise<{ concertId: string }> }

// PUT / DELETE /watchlist/:concertId (contracts/tv-api.md): idempotent; 204, or 404 for an unknown concert.
async function change(request: Request, { params }: Params, inList: boolean): Promise<Response> {
  const denied = requireDevice(request)
  if (denied) return denied
  const { concertId } = await params
  if (!UUID_RE.test(concertId)) return apiError("notFound")
  const db = getDb()
  if (inList) {
    if (!addToList(db, concertId)) return apiError("notFound")
  } else {
    removeFromList(db, concertId)
  }
  revalidatePath("/", "layout")
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } })
}

export const PUT = (request: Request, ctx: Params) => change(request, ctx, true)
export const DELETE = (request: Request, ctx: Params) => change(request, ctx, false)
