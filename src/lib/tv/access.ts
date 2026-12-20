// Who may reach the app over the network (spec 002, research T1, constitution I "Paired devices").
// The web UI, server actions and artwork stay local-only; from the LAN only the TV API answers, and
// only while the owner has TV access turned on. Exception (constitution 3.9.0, "Owner's computers"):
// the dev server started with `pnpm dev:lan` also serves the whole app to private home-network
// addresses, for the owner's laptops. Decided from the TCP peer address, which a client can't spoof
// (unlike the Host header).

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
 * True for home-network addresses: 10/8, 172.16/12, 192.168/16 and IPv6 unique-local (fc00::/7) and
 * link-local (fe80::/10), also in IPv4-mapped form. Never a public address.
 */
export function isPrivateLan(address: string | undefined): boolean {
  if (!address) return false
  const a = address.toLowerCase()
  const v4 = a.startsWith("::ffff:") ? a.slice("::ffff:".length) : a
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(v4)
  if (m) {
    const [x, y] = [Number(m[1]), Number(m[2])]
    if ([m[1], m[2], m[3], m[4]].some((n) => Number(n) > 255)) return false
    return x === 10 || (x === 172 && y >= 16 && y <= 31) || (x === 192 && y === 168)
  }
  if (!a.includes(":") || a.startsWith("::ffff:")) return false
  return /^f[cd][0-9a-f]{0,2}:/.test(a) || /^fe[89ab][0-9a-f]:/.test(a)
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
  /** A server-action request (`Next-Action` header) — never allowed from the LAN for the TV. */
  isServerAction: boolean
  /** `pnpm dev:lan`: the owner's computers on the home network get the whole app. */
  lanBrowsers?: boolean
}

export function allowRequest({ remoteAddress, pathname, tvAccess, isServerAction, lanBrowsers = false }: AccessInput): boolean {
  if (isLoopback(remoteAddress)) return true
  if (lanBrowsers && isPrivateLan(remoteAddress)) return true
  if (!tvAccess || isServerAction) return false
  return pathname.startsWith(TV_API_PREFIX)
}
