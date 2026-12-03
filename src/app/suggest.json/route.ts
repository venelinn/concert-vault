import { getDb } from "@/lib/db/connection"
import { suggestIndexFor } from "@/lib/search/suggest-index"

export const dynamic = "force-dynamic"

// Search suggestions for the top-bar search (see src/lib/search/suggest.ts).
export function GET() {
  return Response.json(suggestIndexFor(getDb()))
}
