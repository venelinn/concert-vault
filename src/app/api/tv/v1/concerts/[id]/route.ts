import { getDb } from "@/lib/db/connection"
import { loadDetail, viewingData } from "@/lib/tv/catalog"
import { apiError, apiJson, requireDevice, UUID_RE } from "../../_lib/respond"

export const dynamic = "force-dynamic"

// GET /concerts/:id (contracts/tv-api.md): details, what plays, and whether it's on My list.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = requireDevice(request)
  if (denied) return denied
  const { id } = await params
  if (!UUID_RE.test(id)) return apiError("notFound")
  const db = getDb()
  const detail = await loadDetail(db, id, viewingData(db))
  return detail ? apiJson(detail) : apiError("notFound")
}
