// `pnpm preview:site` — serves the built published copy (publish/out) on this Mac only, the way
// Netlify does (clean URLs, art as WebP), and stands in for Netlify Forms: a POST to the picks form
// is printed here and answered 200, so Friend picks (spec 004) can be tried before any deploy.
// No password check (that's Netlify's edge function). Build first: pnpm publish:site --no-deploy

import { createServer } from "node:http"
import { readFile, stat } from "node:fs/promises"
import path from "node:path"
import { FORM_NAME, FORM_PATH } from "../src/lib/picks/message.ts"

const out = path.join(process.cwd(), "publish", "out")
const port = Number(process.env.PORT ?? 3040)
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json",
  ".woff2": "font/woff2",
}

async function file(p: string): Promise<string | null> {
  try {
    return (await stat(p)).isFile() ? p : null
  } catch {
    return null
  }
}

async function resolve(urlPath: string): Promise<string | null> {
  const clean = path.normalize(decodeURIComponent(urlPath)).replace(/^(\.\.[/\\])+/, "")
  const base = path.join(out, clean)
  if (!base.startsWith(out)) return null
  return (await file(base)) ?? (await file(`${base}.html`)) ?? (await file(path.join(base, "index.html")))
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost")
  if (req.method === "POST" && url.pathname === FORM_PATH) {
    let body = ""
    for await (const chunk of req) body += chunk
    const fields = Object.fromEntries(new URLSearchParams(body))
    if (fields["form-name"] !== FORM_NAME || fields["bot-field"]) {
      res.writeHead(400).end()
      return
    }
    console.log(`\n── picks from ${fields.name} (${new Date().toLocaleTimeString()}) ──`)
    for (const [k, v] of Object.entries(fields)) if (k !== "form-name" && k !== "bot-field") console.log(`${k}:${v.includes("\n") ? "\n" : " "}${v}`)
    res.writeHead(200, { "Content-Type": "text/html" }).end("ok")
    return
  }
  const found = await resolve(url.pathname)
  if (!found) {
    res.writeHead(404, { "Content-Type": TYPES[".html"] }).end(await readFile(path.join(out, "404.html")))
    return
  }
  const type = found.includes(`${path.sep}art${path.sep}`) ? "image/webp" : (TYPES[path.extname(found)] ?? "application/octet-stream")
  res.writeHead(200, { "Content-Type": type }).end(await readFile(found))
}).listen(port, "127.0.0.1", () => console.log(`Published copy: http://localhost:${port}  (form posts print here)`))
