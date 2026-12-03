import { getDb } from "@/lib/db/connection"
import { suggestIndexFor } from "@/lib/search/suggest-index"

export const dynamic = "force-static"

// Published copy: written once at build time to publish/out/suggest.json (sanitized database).
export function GET() {
  return Response.json(suggestIndexFor(getDb()))
}
