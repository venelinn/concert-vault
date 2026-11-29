import { NextResponse, type NextRequest } from "next/server"
import { getImage, OfflineDisabledError } from "@/lib/online/http"
import { isArtworkHost } from "@/lib/online/providers"

export const dynamic = "force-dynamic"

// Candidate thumbnails for "Identify concert", fetched by the app (gated by the online setting) so
// the browser never contacts third parties directly. Only known artwork hosts are allowed.
export async function GET(request: NextRequest) {
  const url = request.nextUrl.searchParams.get("url") ?? ""
  if (!isArtworkHost(url)) return new NextResponse(null, { status: 400 })
  try {
    const bytes = await getImage(url)
    if (!bytes) return new NextResponse(null, { status: 404 })
    return new NextResponse(Buffer.from(bytes), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=3600" } })
  } catch (error) {
    return new NextResponse(null, { status: error instanceof OfflineDisabledError ? 403 : 502 })
  }
}
