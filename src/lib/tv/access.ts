// Who may reach the app over the network (spec 002, research T1, constitution I "Paired devices").
// The web UI, server actions and artwork stay local-only; from the LAN only the TV API answers, and
// only while the owner has TV access turned on. Decided from the TCP peer address, which a client
// can't spoof (unlike the Host header).

export const TV_API_PREFIX = "/api/tv/v1/"

/** True for 127.0.0.0/8, ::1 and their IPv4-mapped IPv6 forms. */
export function isLoopback(address: string | undefined): boolean {
  if (!address) return false
  const a = address.toLowerCase()
  if (a === "::1" || a === "0:0:0:0:0:0:0:1") return true
  const v4 = a.startsWith("::ffff:") ? a.slice("::ffff:".length) : a
  return /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(v4)
}

/**
 * The normalized path for a raw request target (`..`, `%2e%2e` and duplicate slashes resolved), or
 * null when it can't be parsed. The server forwards this exact path, so what was checked is what
 * Next.js routes.
 */
export function normalizePath(rawUrl: string | undefined): { pathname: string; search: string } | null {
  if (!rawUrl || !rawUrl.startsWith("/")) return null
  try {
    const url = new URL(rawUrl.replace(/^\/+/, "/"), "http://local")
    return { pathname: url.pathname.replace(/\/{2,}/g, "/"), search: url.search }
  } catch {
    return null
  }
}

export type AccessInput = {
  remoteAddress: string | undefined
  pathname: string
  tvAccess: boolean
  /** A server-action request (`Next-Action` header) — never allowed from the LAN. */
  isServerAction: boolean
}

export function allowRequest({ remoteAddress, pathname, tvAccess, isServerAction }: AccessInput): boolean {
  if (isLoopback(remoteAddress)) return true
  if (!tvAccess || isServerAction) return false
  return pathname.startsWith(TV_API_PREFIX)
}
