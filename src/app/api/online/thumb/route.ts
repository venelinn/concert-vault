import { NextResponse, type NextRequest } from "next/server"
import sharp from "sharp"
import { OfflineDisabledError } from "@/lib/online/http"
import { cachedImage } from "@/lib/online/image-cache"
import { isArtworkHost } from "@/lib/online/providers"

export const dynamic = "force-dynamic"

// Candidate thumbnails for "Identify concert", fetched by the app (gated by the online setting) so
// the browser never contacts third parties directly. Only known artwork hosts are allowed.
export async function GET(request: NextRequest) {
  const url = request.nextUrl.searchParams.get("url") ?? ""
  if (!isArtworkHost(url)) return new NextResponse(null, { status: 400 })
  try {
    const bytes = await cachedImage(url)
    if (!bytes) return new NextResponse(null, { status: 404 })
    // Previews only: shrink big originals (fanart.tv backgrounds are 1920 px) before they reach the page.
    const small = await sharp(bytes).rotate().resize({ width: 480, height: 480, fit: "inside", withoutEnlargement: true }).webp({ quality: 78 }).toBuffer()
    return new NextResponse(new Uint8Array(small), { headers: { "Content-Type": "image/webp", "Cache-Control": "private, max-age=3600" } })
  } catch (error) {
    return new NextResponse(null, { status: error instanceof OfflineDisabledError ? 403 : 502 })
  }
}
