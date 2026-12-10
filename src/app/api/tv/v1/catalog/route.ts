import { getDb } from "@/lib/db/connection"
import { catalogQuery } from "@/lib/db/queries"
import { parseCatalogState } from "@/lib/search/url-state"
import { loadSummaries, viewingData } from "@/lib/tv/catalog"
import { apiJson, requireDevice } from "../_lib/respond"

export const dynamic = "force-dynamic"

// GET /catalog?q=&sort=&dir=&list=1&page= (contracts/tv-api.md): the web catalog's search and sort,
// one concert per card (grouping off), so the same query finds the same concerts on both.
// GET /catalog?ids=a,b,c: those concerts' cards, in that order (the TV's own search found them).
const MAX_IDS = 200

export async function GET(request: Request) {
  const denied = requireDevice(request)
  if (denied) return denied
  const url = new URL(request.url)
  const ids = url.searchParams.get("ids")
  if (ids !== null) {
    const db = getDb()
    const items = loadSummaries(db, [...new Set(ids.split(",").filter(Boolean))].slice(0, MAX_IDS), viewingData(db))
    return apiJson({ items, total: items.length, page: 1, pageCount: 1 })
  }
  const params = Object.fromEntries(url.searchParams)
  const state = { ...parseCatalogState(params), group: false }
  const db = getDb()
  const page = catalogQuery(db, state, 48)
  return apiJson({
    items: loadSummaries(db, page.items.map((i) => i.id), viewingData(db)),
    total: page.total,
    page: page.page,
    pageCount: page.pageCount,
  })
}
