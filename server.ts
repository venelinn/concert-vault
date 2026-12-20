// Concert Vault server (spec 002, research T1): the Next.js app in one process, listening on all
// interfaces so paired TVs can reach the TV API, while everything else stays local-only.
//
//   pnpm start   → production (replaces `next start`)
//   pnpm dev:tv  → development, reachable by the TV (plain `pnpm dev` stays on localhost)
//   pnpm dev:lan → dev:tv, and the whole app also opens on the owner's laptops on the home network
//                  (CONCERT_VAULT_LAN=1, dev only; constitution 3.9.0)
//
// Every request is checked against its TCP peer address (src/lib/tv/access.ts): the Mac itself
// gets everything; other devices get only /api/tv/v1/* and only while Settings → TV access is on
// (with dev:lan, home-network addresses get everything too).
// Refused requests get an empty 404, so the LAN learns nothing about the app.

import { createServer } from "node:http"
import next from "next"
import { getDb } from "./src/lib/db/connection.ts"
import { getSettings } from "./src/lib/db/settings.ts"
import { allowRequest, isLoopback, isPrivateLan, normalizePath } from "./src/lib/tv/access.ts"
import { lanAddresses } from "./src/lib/tv/addresses.ts"

const dev = process.env.NODE_ENV !== "production"
// 3031, not Next's 3000: other projects on this Mac use 3000.
const port = Number(process.env.PORT ?? 3031)
// The owner's laptops on the home network get the whole app: dev only, and only when asked for.
const lanBrowsers = dev && process.env.CONCERT_VAULT_LAN === "1"
process.env.NEXT_TELEMETRY_DISABLED = "1"
// Tells Settings → TV that this process listens on the network, and on which port (plain `next dev`
// doesn't set it, so the page can say TVs can't connect).
process.env.CONCERT_VAULT_LAN_PORT = String(port)

/** The TV access setting, re-read at most every 2 s (a SQLite read per request is cheap, but needless). */
let cached = { value: false, at: 0 }
function tvAccess(): boolean {
  const now = Date.now()
  if (now - cached.at > 2000) cached = { value: getSettings(getDb()).tv_access, at: now }
  return cached.value
}

// Tell Next.js the real port, so its "already running at …" notice points at this server.
const app = next({ dev, port, hostname: "localhost" })
const handle = app.getRequestHandler()
await app.prepare()

const server = createServer((req, res) => {
  const target = normalizePath(req.url)
  const allowed =
    target !== null &&
    allowRequest({
      remoteAddress: req.socket.remoteAddress,
      pathname: target.pathname,
      tvAccess: tvAccess(),
      isServerAction: req.headers["next-action"] !== undefined,
      lanBrowsers,
    })
  if (!allowed || !target) {
    res.writeHead(404, { "Content-Length": "0" }).end()
    return
  }
  // Route exactly the path that was checked.
  req.url = target.pathname + target.search
  void handle(req, res)
})

// WebSocket upgrades (dev hot reload) are local-only. Next.js doesn't see this server's upgrades on
// its own; without handing them over, the browser's hot-reload socket fails and the page reloads in a loop.
const upgrade = app.getUpgradeHandler()
server.on("upgrade", (req, socket, head) => {
  if (!isLoopback(req.socket.remoteAddress) && !(lanBrowsers && isPrivateLan(req.socket.remoteAddress))) {
    socket.destroy()
    return
  }
  void upgrade(req, socket, head)
})

server.listen(port, "0.0.0.0", () => {
  console.log(`Concert Vault ${dev ? "(dev) " : ""}on http://localhost:${port} — TV API on the local network when TV access is on`)
  if (lanBrowsers) console.log(`Open on your laptops: ${lanAddresses(port).map((a) => `http://${a}`).join(", ")}`)
})
