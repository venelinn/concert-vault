// Shared pieces of the TV API (specs/002-google-tv-app/contracts/tv-api.md).

import { getDb } from "@/lib/db/connection"
import { verifyToken } from "@/lib/tv/auth"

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

function bearer(request: Request): string | null {
  const m = /^Bearer ([\w-]{16,200})$/.exec(request.headers.get("authorization") ?? "")
  return m ? m[1] : null
}

/** Paired devices only (research T2): a valid, unrevoked device token. Returns an error response or null. */
export function requireDevice(request: Request): Response | null {
  const token = bearer(request)
  if (!token) return apiError("unauthorized")
  return verifyToken(getDb(), token) ? null : apiError("unauthorized")
}

/** The paired device making the request, or null when the token is missing or invalid. */
export function deviceOf(request: Request): { id: string } | null {
  const token = bearer(request)
  return token ? verifyToken(getDb(), token) : null
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
