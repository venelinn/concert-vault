import { revalidatePath } from "next/cache"
import { clearReason, clearReview, flagForReview, isFlagReason } from "@/lib/db/chapter-review"
import { getDb } from "@/lib/db/connection"
import { listDevices } from "@/lib/tv/auth"
import { apiError, deviceOf, requireDevice, UUID_RE } from "../../_lib/respond"

export const dynamic = "force-dynamic"

type Params = { params: Promise<{ concertId: string }> }

const done = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } })

// PUT /review/:concertId (spec 010 contracts/chapter-review.md): flag the concert, with why and where
// playback was ({ reason?, positionSeconds?, song?, detail? }, body optional; no reason = "chapters").
// 204, or 404 for an unknown concert.
export async function PUT(request: Request, { params }: Params) {
  const denied = requireDevice(request)
  if (denied) return denied
  const { concertId } = await params
  if (!UUID_RE.test(concertId)) return apiError("notFound")
  let body: { positionSeconds?: unknown; song?: unknown; reason?: unknown; detail?: unknown } = {}
  const text = await request.text()
  if (text.trim()) {
    try {
      body = JSON.parse(text) as typeof body
    } catch {
      return apiError("invalidRequest")
    }
  }
  const db = getDb()
  const device = deviceOf(request)
  const name = device ? (listDevices(db).find((d) => d.id === device.id)?.name ?? null) : null
  const mark = {
    positionSeconds: typeof body.positionSeconds === "number" ? body.positionSeconds : null,
    song: typeof body.song === "string" ? body.song : null,
    device: name,
    reason: isFlagReason(body.reason) ? body.reason : null,
    detail: typeof body.detail === "string" ? body.detail : null,
  }
  if (!flagForReview(db, concertId, mark)) return apiError("notFound")
  revalidatePath("/", "layout")
  return done()
}

// DELETE /review/:concertId[?reason=sound]: take that reason off (idempotent); no reason = the whole flag.
export async function DELETE(request: Request, { params }: Params) {
  const denied = requireDevice(request)
  if (denied) return denied
  const { concertId } = await params
  if (!UUID_RE.test(concertId)) return apiError("notFound")
  const reason = new URL(request.url).searchParams.get("reason")
  if (isFlagReason(reason)) clearReason(getDb(), concertId, reason)
  else clearReview(getDb(), concertId)
  revalidatePath("/", "layout")
  return done()
}
