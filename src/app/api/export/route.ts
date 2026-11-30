import { exportCatalogJson } from "@/lib/backup/export"
import { getDb } from "@/lib/db/connection"

export const dynamic = "force-dynamic"

// JSON backup download (FR-029, contracts/export-format.md).
export function GET() {
  const day = new Date().toISOString().slice(0, 10)
  return new Response(exportCatalogJson(getDb()), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="concert-vault-${day}.json"`,
      "Cache-Control": "no-store",
    },
  })
}
