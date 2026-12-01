import { getDb } from "@/lib/db/connection"
import { loadDetail, sampleConcertIds } from "@/lib/tv/catalog"
import { apiError, apiJson, requireDevice } from "../../_lib/respond"

export const dynamic = "force-dynamic"

// Playback test (research T15): one concert per container × codec combination. Development only, and
// paired devices only. Kept until the TV app's browse screens (US3) replace the test screen.
export async function GET(request: Request) {
  if (process.env.NODE_ENV === "production") return apiError("notFound")
  const denied = requireDevice(request)
  if (denied) return denied
  const db = getDb()
  const details = await Promise.all(sampleConcertIds(db).map((id) => loadDetail(db, id)))
  return apiJson({ items: details.filter((d) => d !== null) })
}
