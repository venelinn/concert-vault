import { NextResponse } from "next/server"
import { onlineJobStatus } from "@/lib/online/fetch"

export const dynamic = "force-dynamic"

export function GET() {
  return NextResponse.json(onlineJobStatus(), { headers: { "Cache-Control": "no-store" } })
}
