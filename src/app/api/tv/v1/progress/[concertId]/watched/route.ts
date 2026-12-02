import { revalidatePath } from "next/cache"
import { getDb } from "@/lib/db/connection"
import { markWatched } from "@/lib/db/progress"
import { apiError, requireDevice, UUID_RE } from "../../../_lib/respond"

export const dynamic = "force-dynamic"

// POST /progress/:concertId/watched (contracts/tv-api.md): "Mark watched" without playing.
export async function POST(request: Request, { params }: { params: Promise<{ concertId: string }> }) {
  const denied = requireDevice(request)
  if (denied) return denied
  const { concertId } = await params
  if (!UUID_RE.test(concertId) || !markWatched(getDb(), concertId)) return apiError("notFound")
  revalidatePath("/", "layout")
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } })
}
