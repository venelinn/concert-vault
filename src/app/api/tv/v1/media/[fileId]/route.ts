import { createReadStream } from "node:fs"
import { Readable } from "node:stream"
import { getDb } from "@/lib/db/connection"
import { holdAwake } from "@/lib/tv/keep-awake"
import { resolveMediaFile } from "@/lib/tv/media"
import { contentTypeFor, parseRange } from "@/lib/tv/range"
import { apiError, requireDevice, UUID_RE } from "../../_lib/respond"

export const dynamic = "force-dynamic"

type Params = { params: Promise<{ fileId: string }> }

// Streams one media file unchanged, with byte ranges for seeking (contracts/tv-api.md, research T3).
async function serve(request: Request, { params }: Params, withBody: boolean): Promise<Response> {
  const denied = requireDevice(request)
  if (denied) return denied
  const { fileId } = await params
  if (!UUID_RE.test(fileId)) return apiError("notFound")
  const file = await resolveMediaFile(getDb(), fileId)
  if (!file) return apiError("unavailable")

  const range = parseRange(request.headers.get("range"), file.size)
  const headers = new Headers({
    "Accept-Ranges": "bytes",
    "Content-Type": contentTypeFor(file.name),
    "Cache-Control": "no-store",
  })
  if (range.kind === "unsatisfiable") {
    headers.set("Content-Range", `bytes */${file.size}`)
    return new Response(null, { status: 416, headers })
  }
  const start = range.kind === "partial" ? range.range.start : 0
  const end = range.kind === "partial" ? range.range.end : file.size - 1
  headers.set("Content-Length", String(file.size === 0 ? 0 : end - start + 1))
  if (range.kind === "partial") headers.set("Content-Range", `bytes ${start}-${end}/${file.size}`)
  const status = range.kind === "partial" ? 206 : 200
  if (!withBody || file.size === 0) return new Response(null, { status, headers })

  const release = holdAwake()
  const stream = createReadStream(file.path, { start, end, highWaterMark: 1024 * 1024 })
  stream.once("close", release)
  request.signal.addEventListener("abort", () => stream.destroy(), { once: true })
  return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, { status, headers })
}

export function GET(request: Request, context: Params) {
  return serve(request, context, true)
}

export function HEAD(request: Request, context: Params) {
  return serve(request, context, false)
}
