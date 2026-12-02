import { API_VERSION, apiJson } from "../_lib/respond"

export const dynamic = "force-dynamic"

// No token: lets the TV check it reached Concert Vault and that the API versions match (FR-013).
export function GET() {
  return apiJson({ app: "concert-vault", api: API_VERSION })
}
