import { getDb } from "@/lib/db/connection"
import { storeSessions } from "@/lib/history/sessions"
import { apiError, apiJson, deviceOf } from "../_lib/respond"

export const dynamic = "force-dynamic"

const MAX_BATCH = 50

// POST /sessions (spec 007 contracts/viewing-sessions.md): a paired TV's viewings. Stored once per id;
// the answer lists every id the Mac now holds, so the TV can mark them delivered.
export async function POST(request: Request) {
  const device = deviceOf(request)
  if (!device) return apiError("unauthorized")
  let body: { sessions?: unknown }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return apiError("invalidRequest")
  }
  if (!Array.isArray(body.sessions) || body.sessions.length > MAX_BATCH) return apiError("invalidRequest")
  const { stored } = storeSessions(getDb(), device.id, body.sessions, "paired")
  return apiJson({ stored })
}
