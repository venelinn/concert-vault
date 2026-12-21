import { getDb } from "@/lib/db/connection"
import { STATS_PERIODS, tvStats } from "@/lib/history/tv-stats"
import { apiJson, requireDevice } from "../_lib/respond"

export const dynamic = "force-dynamic"

// GET /stats?days=7|30|180 (contracts/tv-api.md "Stats"): what was watched in that period, when, and
// the bands watched most, for the TV's stats screen.
export async function GET(request: Request) {
  const denied = requireDevice(request)
  if (denied) return denied
  const asked = Number(new URL(request.url).searchParams.get("days"))
  const days = STATS_PERIODS.find((d) => d === asked) ?? 30
  return apiJson(tvStats(getDb(), days))
}
