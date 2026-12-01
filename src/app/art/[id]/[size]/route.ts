import { artworkResponse } from "@/lib/artwork/serve"

type Params = { params: Promise<{ id: string; size: string }> }

// Streams cached artwork (research R11). The file name changes when the image changes, so it is immutable.
export async function GET(_request: Request, { params }: Params) {
  const { id, size } = await params
  return artworkResponse(id, size)
}
