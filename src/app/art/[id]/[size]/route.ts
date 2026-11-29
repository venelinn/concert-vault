import { readFile } from "node:fs/promises"
import { NextResponse } from "next/server"
import { existingCachePath } from "@/lib/artwork/process"
import { getArtwork } from "@/lib/artwork/repo"
import { getDb } from "@/lib/db/connection"

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

type Params = { params: Promise<{ id: string; size: string }> }

// Streams cached artwork (research R11). The file name changes when the image changes, so it is immutable.
export async function GET(_request: Request, { params }: Params) {
  const { id, size } = await params
  if (!UUID_RE.test(id) || (size !== "sm" && size !== "lg")) return new NextResponse(null, { status: 404 })
  const row = getArtwork(getDb(), id)
  if (!row) return new NextResponse(null, { status: 404 })
  const file = existingCachePath(row.cache_key, size)
  if (!file) return new NextResponse(null, { status: 404 })
  try {
    const body = await readFile(file)
    return new NextResponse(body, {
      headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=31536000, immutable" },
    })
  } catch {
    return new NextResponse(null, { status: 404 })
  }
}
