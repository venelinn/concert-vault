import { artworkDir, getDb } from "@/lib/db/connection"
import { defaultSchemaPath, sqlExport } from "@/lib/portability/sql-export"

export const dynamic = "force-dynamic"

// Postgres / Supabase SQL download (FR-032, contracts/postgres-export.md), streamed.
export function GET() {
  const day = new Date().toISOString().slice(0, 10)
  const chunks = sqlExport(getDb(), { schemaPath: defaultSchemaPath(), artworkDir: artworkDir() })
  const encoder = new TextEncoder()
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      const next = chunks.next()
      if (next.done) controller.close()
      else controller.enqueue(encoder.encode(next.value))
    },
  })
  return new Response(body, {
    headers: {
      "Content-Type": "application/sql; charset=utf-8",
      "Content-Disposition": `attachment; filename="concert-vault-postgres-${day}.sql"`,
      "Cache-Control": "no-store",
    },
  })
}
