import { revalidatePath } from "next/cache"
import { clearReview, flagForReview } from "@/lib/db/chapter-review"
import { getDb } from "@/lib/db/connection"
import { listDevices } from "@/lib/tv/auth"
import { apiError, deviceOf, requireDevice, UUID_RE } from "../../_lib/respond"

export const dynamic = "force-dynamic"

type Params = { params: Promise<{ concertId: string }> }

const done = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } })

// PUT /review/:concertId (spec 010 contracts/chapter-review.md): flag the chapters for review, with
// where playback was ({ positionSeconds?, song? }, body optional). 204, or 404 for an unknown concert.
export async function PUT(request: Request, { params }: Params) {
  const denied = requireDevice(request)
  if (denied) return denied
  const { concertId } = await params
  if (!UUID_RE.test(concertId)) return apiError("notFound")
  let body: { positionSeconds?: unknown; song?: unknown } = {}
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
  }
  if (!flagForReview(db, concertId, mark)) return apiError("notFound")
  revalidatePath("/", "layout")
  return done()
}

// DELETE /review/:concertId: unflag (idempotent).
export async function DELETE(request: Request, { params }: Params) {
  const denied = requireDevice(request)
  if (denied) return denied
  const { concertId } = await params
  if (!UUID_RE.test(concertId)) return apiError("notFound")
  clearReview(getDb(), concertId)
  revalidatePath("/", "layout")
  return done()
}
