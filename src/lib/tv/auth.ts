// Pairing and device tokens for the TV API (spec 002 research T2, data-model.md `paired_device` and
// "Pairing code"). The code lives in memory only; tokens are stored as SHA-256 hashes, never in clear.

import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from "node:crypto"
import type { Db } from "../db/connection.ts"
import { stmt } from "../db/statements.ts"

export const CODE_TTL_MS = 5 * 60_000
export const MAX_ATTEMPTS = 5
const SEEN_THROTTLE_MS = 60_000

type PairingCode = { code: string; expiresAt: number; attempts: number }

// Kept on globalThis: Next.js may load this module more than once (route handlers, server actions,
// dev reloads), and there must be exactly one code per process.
const store = globalThis as typeof globalThis & { __cvPairingCode?: PairingCode | null }

export type PairedDevice = { id: string; name: string; pairedAt: string; lastSeenAt: string | null }

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex")

/** Creates a new pairing code, replacing any previous one. */
export function newPairingCode(now = Date.now()): { code: string; expiresAt: number } {
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0")
  store.__cvPairingCode = { code, expiresAt: now + CODE_TTL_MS, attempts: 0 }
  return { code, expiresAt: now + CODE_TTL_MS }
}

/** The active code, if any (for Settings → TV after a reload). */
export function currentPairingCode(now = Date.now()): { code: string; expiresAt: number } | null {
  const c = store.__cvPairingCode
  if (!c || c.expiresAt <= now || c.attempts >= MAX_ATTEMPTS) return null
  return { code: c.code, expiresAt: c.expiresAt }
}

export function clearPairingCode(): void {
  store.__cvPairingCode = null
}

export type PairResult =
  | { ok: true; deviceId: string; token: string }
  | { ok: false; error: "invalidRequest" | "codeInvalid" | "tooManyAttempts" }

/** Exchanges the pairing code for a device token. A wrong code counts as one attempt. */
export function pair(db: Db, code: unknown, deviceName: unknown, now = Date.now()): PairResult {
  const name = typeof deviceName === "string" ? deviceName.trim() : ""
  if (typeof code !== "string" || !/^\d{6}$/.test(code) || name.length < 1 || name.length > 60) return { ok: false, error: "invalidRequest" }
  const c = store.__cvPairingCode
  if (!c || c.expiresAt <= now) return { ok: false, error: "codeInvalid" }
  if (c.attempts >= MAX_ATTEMPTS) return { ok: false, error: "tooManyAttempts" }
  const match = timingSafeEqual(Buffer.from(code), Buffer.from(c.code))
  if (!match) {
    c.attempts += 1
    return { ok: false, error: c.attempts >= MAX_ATTEMPTS ? "tooManyAttempts" : "codeInvalid" }
  }
  store.__cvPairingCode = null // single use
  const token = randomBytes(32).toString("base64url")
  const deviceId = randomUUID()
  stmt(db, "INSERT INTO paired_device (id, name, token_hash, paired_at, last_seen_at) VALUES (?, ?, ?, ?, NULL)").run(deviceId, name, hashToken(token), new Date(now).toISOString())
  return { ok: true, deviceId, token }
}

/** The device a bearer token belongs to, or null. Updates `last_seen_at` at most once a minute. */
export function verifyToken(db: Db, token: string, now = Date.now()): { id: string } | null {
  const hash = hashToken(token)
  const row = stmt(db, "SELECT id, token_hash, last_seen_at FROM paired_device WHERE token_hash = ?").get(hash) as
    | { id: string; token_hash: string; last_seen_at: string | null }
    | undefined
  // The lookup is by hash (an index probe); compare again in constant time for good measure.
  if (!row || !timingSafeEqual(Buffer.from(row.token_hash), Buffer.from(hash))) return null
  if (!row.last_seen_at || now - Date.parse(row.last_seen_at) >= SEEN_THROTTLE_MS) {
    stmt(db, "UPDATE paired_device SET last_seen_at = ? WHERE id = ?").run(new Date(now).toISOString(), row.id)
  }
  return { id: row.id }
}

export function listDevices(db: Db): PairedDevice[] {
  const rows = stmt(db, "SELECT id, name, paired_at, last_seen_at FROM paired_device ORDER BY paired_at DESC").all() as {
    id: string
    name: string
    paired_at: string
    last_seen_at: string | null
  }[]
  return rows.map((r) => ({ id: r.id, name: r.name, pairedAt: r.paired_at, lastSeenAt: r.last_seen_at }))
}

/** Revokes a device: its token fails on the next request (FR-008). */
export function removeDevice(db: Db, id: string): boolean {
  return Number(stmt(db, "DELETE FROM paired_device WHERE id = ?").run(id).changes) > 0
}

