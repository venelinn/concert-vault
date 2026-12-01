import { readFile } from "node:fs/promises"
import { getDb } from "@/lib/db/connection"
import { resolveMediaFile } from "@/lib/tv/media"
import { chapterThumb, parseThumbSecond } from "@/lib/tv/thumbs"
import { apiError, requireDevice, UUID_RE } from "../../_lib/respond"

export const dynamic = "force-dynamic"

type Params = { params: Promise<{ fileId: string }> }

// GET /thumbs/:fileId?t=<second> (contracts/tv-api.md): a small JPEG frame for a setlist preview.
export async function GET(request: Request, { params }: Params): Promise<Response> {
  const denied = requireDevice(request)
  if (denied) return denied
  const { fileId } = await params
  if (!UUID_RE.test(fileId)) return apiError("notFound")
  const second = parseThumbSecond(new URL(request.url).searchParams.get("t"))
  if (second === null) return apiError("invalidRequest")
  const file = await resolveMediaFile(getDb(), fileId)
  if (!file) return apiError("unavailable")
  const thumb = await chapterThumb(file.path, fileId, second)
  if (!thumb) return apiError("unavailable")
  return new Response(new Uint8Array(await readFile(thumb)), {
    // A frame never changes, so the TV may keep it.
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=31536000, immutable" },
  })
}
