import { revalidatePath } from "next/cache"
import { getDb } from "@/lib/db/connection"
import { clearProgress, reportProgress } from "@/lib/db/progress"
import { apiError, apiJson, requireDevice, UUID_RE } from "../../_lib/respond"

export const dynamic = "force-dynamic"

type Params = { params: Promise<{ concertId: string }> }

// PUT /progress/:concertId (contracts/tv-api.md): where playback is; the Mac applies the 90% rule.
export async function PUT(request: Request, { params }: Params) {
  const denied = requireDevice(request)
  if (denied) return denied
  const { concertId } = await params
  if (!UUID_RE.test(concertId)) return apiError("notFound")
  let body: { fileId?: unknown; positionSeconds?: unknown; playedSeconds?: unknown; durationSeconds?: unknown }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return apiError("invalidRequest")
  }
  const fileId = typeof body.fileId === "string" && UUID_RE.test(body.fileId) ? body.fileId : null
  const duration = typeof body.durationSeconds === "number" ? body.durationSeconds : null
  if (typeof body.positionSeconds !== "number" || typeof body.playedSeconds !== "number") return apiError("invalidRequest")
  const db = getDb()
  if (!db.prepare("SELECT 1 FROM concert WHERE id = ?").get(concertId)) return apiError("notFound")
  const result = reportProgress(db, concertId, { fileId, positionSeconds: body.positionSeconds, playedSeconds: body.playedSeconds, durationSeconds: duration })
  if (!result) return apiError("invalidRequest")
  revalidatePath("/", "layout")
  return apiJson(result)
}

// DELETE /progress/:concertId: "Start over" / "Mark unwatched".
export async function DELETE(request: Request, { params }: Params) {
  const denied = requireDevice(request)
  if (denied) return denied
  const { concertId } = await params
  if (!UUID_RE.test(concertId)) return apiError("notFound")
  clearProgress(getDb(), concertId)
  revalidatePath("/", "layout")
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } })
}
