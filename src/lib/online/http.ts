// The ONLY place that talks to the network (Constitution I, research R12). Generic User-Agent, no
// cookies, timeouts, size caps and a per-host pace so free services aren't hammered. Callers must
// check the `online_artwork` setting first (see `assertOnline`).

import { getDb } from "../db/connection.ts"
import { getSettings } from "../db/settings.ts"

const USER_AGENT = "concert-vault/0.1 (personal media catalog)"
// Wikimedia throttles (429) clients whose User-Agent names no contact page; it gets the project's public
// repository (owner's choice, spec 017 M15). Other hosts keep the generic one.
const WIKIMEDIA_USER_AGENT = "concert-vault/0.1 (https://github.com/venelinn/concert-vault; personal media catalog)"
const WIKIMEDIA = /(^|\.)(wikimedia|wikipedia|wikidata)\.org$/
const TIMEOUT_MS = 15_000
const MAX_BYTES = 20 * 1024 * 1024
// Wikimedia Commons answers 429 to a quick run of thumbnails (spec 017): one a second.
const MIN_GAP_MS: Record<string, number> = { "musicbrainz.org": 1100, "www.theaudiodb.com": 1100, "webservice.fanart.tv": 400, "commons.wikimedia.org": 1000 }
/** Wikipedia's language sites share one pace (and one limit). */
const paceKey = (host: string) => (host.endsWith(".wikipedia.org") ? "wikipedia.org" : host)
const gapFor = (host: string) => MIN_GAP_MS[host] ?? (WIKIMEDIA.test(host) ? 1000 : 250)

const lastCall = new Map<string, Promise<void>>()

export class OfflineDisabledError extends Error {
  constructor() {
    super("Online artwork is turned off")
  }
}

export function assertOnline(): void {
  if (!getSettings(getDb()).online_artwork) throw new OfflineDisabledError()
}

async function pace(host: string): Promise<void> {
  const gap = gapFor(host)
  const key = paceKey(host)
  const previous = lastCall.get(key) ?? Promise.resolve()
  const mine = previous.then(() => new Promise<void>((r) => setTimeout(r, gap)))
  lastCall.set(key, mine)
  await previous
}

async function request(url: string, accept: string): Promise<Response> {
  assertOnline()
  const host = new URL(url).host
  await pace(host)
  const res = await fetch(url, {
    headers: { "User-Agent": WIKIMEDIA.test(host) ? WIKIMEDIA_USER_AGENT : USER_AGENT, Accept: accept },
    redirect: "follow",
    credentials: "omit",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  return res
}

export async function getJson<T>(url: string): Promise<T | null> {
  try {
    const res = await request(url, "application/json")
    if (!res.ok) return null
    return (await res.json()) as T
  } catch (error) {
    if (error instanceof OfflineDisabledError) throw error
    return null
  }
}

/**
 * Like getJson, but tells a failed lookup (refused, rate-limited, timed out, offline) apart from an
 * empty answer: `null` means it failed, so callers can say so instead of showing "no results".
 */
export async function tryJson<T>(url: string): Promise<T | null> {
  try {
    const res = await request(url, "application/json")
    if (!res.ok) {
      console.warn(`[online] ${new URL(url).host} answered ${res.status}`)
      return null
    }
    return (await res.json()) as T
  } catch (error) {
    if (error instanceof OfflineDisabledError) throw error
    console.warn(`[online] ${new URL(url).host} failed: ${error instanceof Error ? error.message : String(error)}`)
    return null
  }
}

/** Only the HTTP status of a GET (for checking an API key); `null` when the request failed. */
export async function fetchStatus(url: string): Promise<number | null> {
  try {
    return (await request(url, "application/json")).status
  } catch (error) {
    if (error instanceof OfflineDisabledError) throw error
    return null
  }
}

/** Downloads an image (≤ 20 MB, image/* only). */
export async function getImage(url: string): Promise<Uint8Array | null> {
  try {
    const res = await request(url, "image/*")
    if (!res.ok || !(res.headers.get("content-type") ?? "").startsWith("image/")) return null
    const length = Number(res.headers.get("content-length") ?? 0)
    if (length > MAX_BYTES) return null
    const buf = new Uint8Array(await res.arrayBuffer())
    return buf.byteLength > MAX_BYTES ? null : buf
  } catch (error) {
    if (error instanceof OfflineDisabledError) throw error
    return null
  }
}
