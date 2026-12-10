import { getDb } from "@/lib/db/connection"
import { parseCatalogState } from "@/lib/search/url-state"
import { loadBrowse } from "@/lib/tv/browse"
import { apiJson, requireDevice } from "../_lib/respond"

export const dynamic = "force-dynamic"

// GET /browse?genre=&quality=&sound=&decade=&type=&sort=&dir=&list=1&group=0 (contracts/tv-api.md): the Concerts tab's rails.
export async function GET(request: Request) {
  const denied = requireDevice(request)
  if (denied) return denied
  const state = parseCatalogState(Object.fromEntries(new URL(request.url).searchParams))
  return apiJson(loadBrowse(getDb(), state))
}
