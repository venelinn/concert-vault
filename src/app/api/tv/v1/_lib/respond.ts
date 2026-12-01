// Shared pieces of the TV API (specs/002-google-tv-app/contracts/tv-api.md).

import { createHash, timingSafeEqual } from "node:crypto"

export const API_VERSION = 1

export type ApiError = "unauthorized" | "notFound" | "unavailable" | "invalidRequest" | "codeInvalid" | "tooManyAttempts"

const STATUS: Record<ApiError, number> = {
  unauthorized: 401,
  notFound: 404,
  unavailable: 404,
  invalidRequest: 400,
  codeInvalid: 409,
  tooManyAttempts: 423,
}

export function apiError(error: ApiError): Response {
  return Response.json({ error }, { status: STATUS[error], headers: { "Cache-Control": "no-store" } })
}

export function apiJson(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } })
}

const sha256 = (s: string) => createHash("sha256").update(s).digest()

function bearer(request: Request): string | null {
  const m = /^Bearer ([\w-]{16,200})$/.exec(request.headers.get("authorization") ?? "")
  return m ? m[1] : null
}

/**
 * Phase 0 (research T15): until pairing ships (US1-B), the only accepted credential is the dev token
 * from CONCERT_VAULT_TV_DEV_TOKEN, and only outside production. Returns an error response or null.
 */
export function requireDevice(request: Request): Response | null {
  const token = bearer(request)
  const dev = process.env.NODE_ENV !== "production" ? process.env.CONCERT_VAULT_TV_DEV_TOKEN : undefined
  if (!token || !dev || dev.length < 16) return apiError("unauthorized")
  return timingSafeEqual(sha256(token), sha256(dev)) ? null : apiError("unauthorized")
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
