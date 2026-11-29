import { NextResponse } from "next/server"
import { getDb } from "@/lib/db/connection"
import { getLatestSyncStatus } from "@/lib/scan/runner"

export const dynamic = "force-dynamic"

// Polled once a second while a sync runs (research R4).
export function GET() {
  return NextResponse.json(getLatestSyncStatus(getDb()), { headers: { "Cache-Control": "no-store" } })
}
