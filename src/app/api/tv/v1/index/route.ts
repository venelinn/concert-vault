import { getDb } from "@/lib/db/connection"
import { stmt } from "@/lib/db/statements"
import { loadSummaries } from "@/lib/tv/catalog"
import { buildIndex } from "@/lib/tv/search-index"
import { requireDevice } from "../_lib/respond"

export const dynamic = "force-dynamic"

// GET /index (spec 007 contracts/viewing-sessions.md): the catalog as the TV searches it, with an ETag
// so an unchanged catalog costs one small request.
export async function GET(request: Request) {
  const denied = requireDevice(request)
  if (denied) return denied
  const db = getDb()
  const ids = (stmt(db, "SELECT id FROM concert ORDER BY (sort_date IS NULL), sort_date DESC, sort_artist, id").all() as { id: string }[]).map((r) => r.id)
  const index = buildIndex(db, loadSummaries(db, ids))
  const etag = `"${index.version}"`
  if (request.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers: { ETag: etag, "Cache-Control": "no-cache" } })
  return Response.json(index, { headers: { ETag: etag, "Cache-Control": "no-cache" } })
}
