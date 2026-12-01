// Concert Vault server (spec 002, research T1): the Next.js app in one process, listening on all
// interfaces so paired TVs can reach the TV API, while everything else stays local-only.
//
//   pnpm start   → production (replaces `next start`)
//   pnpm dev:tv  → development, reachable by the TV (plain `pnpm dev` stays on localhost)
//
// Every request is checked against its TCP peer address (src/lib/tv/access.ts): the Mac itself
// gets everything; other devices get only /api/tv/v1/* and only while Settings → TV access is on.
// Refused requests get an empty 404, so the LAN learns nothing about the app.

import { createServer } from "node:http"
import next from "next"
import { getDb } from "./src/lib/db/connection.ts"
import { getSettings } from "./src/lib/db/settings.ts"
import { allowRequest, isLoopback, normalizePath } from "./src/lib/tv/access.ts"

const dev = process.env.NODE_ENV !== "production"
const port = Number(process.env.PORT ?? 3000)
process.env.NEXT_TELEMETRY_DISABLED = "1"

/** The TV access setting, re-read at most every 2 s (a SQLite read per request is cheap, but needless). */
let cached = { value: false, at: 0 }
function tvAccess(): boolean {
  const now = Date.now()
  if (now - cached.at > 2000) cached = { value: getSettings(getDb()).tv_access, at: now }
  return cached.value
}

const app = next({ dev })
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
    })
  if (!allowed || !target) {
    res.writeHead(404, { "Content-Length": "0" }).end()
    return
  }
  // Route exactly the path that was checked.
  req.url = target.pathname + target.search
  void handle(req, res)
})

// WebSocket upgrades (dev hot reload, which Next.js attaches to this server itself) are local-only.
// Prepended so a LAN socket is closed before any other listener sees it.
server.prependListener("upgrade", (req, socket) => {
  if (!isLoopback(req.socket.remoteAddress)) socket.destroy()
})

server.listen(port, "0.0.0.0", () => {
  console.log(`Concert Vault ${dev ? "(dev) " : ""}on http://localhost:${port} — TV API on the local network when TV access is on`)
})
