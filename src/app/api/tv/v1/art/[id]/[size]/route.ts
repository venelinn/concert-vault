import { artworkResponse } from "@/lib/artwork/serve"
import { requireDevice } from "../../../_lib/respond"

export const dynamic = "force-dynamic"

type Params = { params: Promise<{ id: string; size: string }> }

// Artwork for paired TVs: same bytes as the web app's /art/[id]/[size] (contracts/tv-api.md).
export async function GET(request: Request, { params }: Params) {
  const denied = requireDevice(request)
  if (denied) return denied
  const { id, size } = await params
  return artworkResponse(id, size)
}
