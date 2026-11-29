// Netlify Edge Function: a password in front of every published page, data file and image (FR-060).
// The password itself is never deployed: only its SHA-256 lives in the site's environment
// (`PUBLISH_PASSWORD_HASH`, set by `pnpm publish:site --set-password`). Without it, nobody gets in.

declare const Netlify: { env: { get(name: string): string | undefined } }
type Context = { next(): Promise<Response> }

const encoder = new TextEncoder()

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("")
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

function denied(): Response {
  return new Response("Password required", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Concert Vault", charset="UTF-8"', "Cache-Control": "no-store" },
  })
}

export default async function auth(request: Request, context: Context): Promise<Response> {
  const expected = Netlify.env.get("PUBLISH_PASSWORD_HASH")?.toLowerCase()
  if (!expected) return new Response("This site has no password yet.", { status: 503, headers: { "Cache-Control": "no-store" } })
  const [scheme, encoded] = (request.headers.get("authorization") ?? "").split(" ")
  if (scheme !== "Basic" || !encoded) return denied()
  try {
    const decoded = new TextDecoder().decode(Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0)))
    const password = decoded.slice(decoded.indexOf(":") + 1)
    if (safeEqual(await sha256Hex(password), expected)) return context.next()
  } catch {
    // Malformed header: fall through.
  }
  return denied()
}

export const config = { path: "/*" }
