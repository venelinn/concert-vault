import { getDb } from "@/lib/db/connection"
import { pair } from "@/lib/tv/auth"
import { apiError, apiJson } from "../_lib/respond"

export const dynamic = "force-dynamic"

// POST /pair (contracts/tv-api.md): exchange the code shown in Settings → TV for a device token.
export async function POST(request: Request) {
  let body: { code?: unknown; deviceName?: unknown }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return apiError("invalidRequest")
  }
  const result = pair(getDb(), body?.code, body?.deviceName)
  if (!result.ok) return apiError(result.error)
  return apiJson({ deviceId: result.deviceId, token: result.token })
}
