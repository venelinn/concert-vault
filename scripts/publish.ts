// `pnpm publish:site` — builds the password-protected, read-only web copy and deploys it to Netlify
// (FR-058–FR-062, research R19). The real catalog is only read; the site is built from a
// sanitized copy in publish/data, and nothing is ever read back from Netlify.
//
//   pnpm publish:site                 build + privacy scan + deploy (production)
//   pnpm publish:site --no-deploy     build + privacy scan only (look at publish/out)
//   pnpm publish:site --draft         deploy to a draft URL only (the live site is untouched)
//   pnpm publish:site --set-password  set/replace the site password first (asks for it)
//   pnpm publish:site --from-app      non-interactive (used by Settings → Publish now)

import { spawnSync } from "node:child_process"
import { copyFile, mkdir, rm, symlink, writeFile } from "node:fs/promises"
import { existsSync, readFileSync } from "node:fs"
import { createHash } from "node:crypto"
import path from "node:path"
import { createInterface } from "node:readline"
import { DatabaseSync } from "node:sqlite"
import { existingCachePath } from "../src/lib/artwork/process.ts"
import { openDatabase } from "../src/lib/db/connection.ts"
import { FORM_PATH, formSkeleton } from "../src/lib/picks/message.ts"
import { privacyScan, privateNeedles, referencedArtwork, sanitizeDatabase } from "../src/lib/publish/sanitize.ts"

const args = new Set(process.argv.slice(2))
const root = process.cwd()
const realData = path.resolve(process.env.CONCERT_VAULT_DATA_DIR ?? path.join(root, "data"))
const pub = path.join(root, "publish")
const pubData = path.join(pub, "data")
const out = path.join(pub, "out")
const statusFile = path.join(realData, "publish.json")

type Status = { state: "running" | "done" | "failed"; step: string; startedAt: string; finishedAt?: string; url?: string; concerts?: number; error?: string }
let status: Status = { state: "running", step: "snapshot", startedAt: new Date().toISOString() }
const previous = existsSync(statusFile) ? (JSON.parse(readFileSync(statusFile, "utf8")) as Partial<Status>) : {}

async function report(next: Partial<Status>) {
  status = { ...status, ...next }
  await writeFile(statusFile, JSON.stringify({ ...status, url: status.url ?? previous.url }, null, 2))
  if (next.step) console.log(`\n▸ ${next.step}`)
}

function run(cmd: string, argv: string[], env: NodeJS.ProcessEnv = process.env, capture = false) {
  const r = spawnSync(cmd, argv, { cwd: root, env, stdio: capture ? ["inherit", "pipe", "inherit"] : "inherit", encoding: "utf8" })
  if (r.status !== 0) throw new Error(`${cmd} ${argv.join(" ")} failed (exit ${r.status})`)
  return r.stdout ?? ""
}

const netlify = (argv: string[], capture = false) => run("pnpm", ["--package=netlify-cli@latest", "dlx", "netlify", ...argv], process.env, capture)

async function askHidden(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true })
  const muted = rl as unknown as { _writeToOutput: (s: string) => void; output: NodeJS.WriteStream }
  let asking = true
  muted._writeToOutput = (s: string) => {
    if (!asking || s.includes(question)) muted.output.write(s)
  }
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      asking = false
      rl.close()
      process.stdout.write("\n")
      resolve(answer)
    })
  })
}

async function main() {
  const dbFile = path.join(realData, "concert-vault.db")
  if (!existsSync(dbFile)) throw new Error(`No catalog at ${dbFile}. Add a source and sync first.`)
  if (args.has("--from-app") && !existsSync(path.join(root, ".netlify", "state.json")) && !args.has("--no-deploy")) {
    throw new Error("This folder isn't linked to a Netlify site yet. Run `pnpm publish:site` once in Terminal.")
  }

  await report({ step: "snapshot" })
  await rm(pub, { recursive: true, force: true })
  await mkdir(pubData, { recursive: true })
  const copy = path.join(pubData, "concert-vault.db")
  const source = new DatabaseSync(dbFile, { readOnly: true })
  const needles = privateNeedles(source, readFileSync(path.join(root, "messages", "en.json"), "utf8"))
  source.exec(`VACUUM INTO '${copy.replaceAll("'", "''")}'`)
  source.close()
  const db = openDatabase(copy)
  sanitizeDatabase(db)
  const concerts = (db.prepare("SELECT COUNT(*) AS n FROM concert").get() as { n: number }).n
  db.close()
  // Cached artwork is only read during the build; only images the pages use are copied out.
  await symlink(path.join(realData, "artwork"), path.join(pubData, "artwork"), "dir")

  await report({ step: "build" })
  // Always a production build, whatever started this script (the app's Publish button runs it from
  // a dev server's environment).
  try {
    run("pnpm", ["exec", "next", "build"], { ...process.env, NODE_ENV: "production", CONCERT_VAULT_PUBLISH: "1", CONCERT_VAULT_DATA_DIR: pubData, NEXT_TELEMETRY_DISABLED: "1" })
  } finally {
    // The static build also writes route types for its own (publish-only) routes into .next/types,
    // which would break `pnpm typecheck` for the local app: removed even when the build fails.
    await rm(path.join(root, ".next", "types"), { recursive: true, force: true })
  }
  if (!existsSync(path.join(out, "index.html"))) throw new Error(`Build finished but ${out}/index.html is missing.`)

  await report({ step: "artwork" })
  process.env.CONCERT_VAULT_DATA_DIR = pubData
  const refs = await referencedArtwork(out)
  for (const ref of refs) {
    const [id, size] = ref.split("/") as [string, "sm" | "lg"]
    const file = existingCachePath(id, size)
    if (!file) continue
    await mkdir(path.join(out, "art", id), { recursive: true })
    await copyFile(file, path.join(out, "art", id, size))
  }
  await writeFile(
    path.join(out, "_headers"),
    ["/art/*", "  Content-Type: image/webp", "  Cache-Control: public, max-age=31536000, immutable", "/*", "  X-Robots-Tag: noindex, nofollow", "  Referrer-Policy: no-referrer", ""].join("\n"),
  )
  console.log(`  ${refs.size} images`)
  // Friend picks (spec 004): a hidden static form so Netlify Forms registers "picks" (research F1).
  await writeFile(path.join(out, FORM_PATH.slice(1)), formSkeleton())

  await report({ step: "privacy check" })
  const hits = await privacyScan(out, needles)
  if (hits.length > 0) {
    for (const h of hits.slice(0, 20)) console.error(`  ✗ ${h.file} contains a private value (${h.needle.slice(0, 40)}…)`)
    throw new Error(`Privacy check failed: ${hits.length} leak(s). Nothing was deployed.`)
  }
  console.log(`  clean (${needles.length} private values checked)`)

  if (args.has("--no-deploy")) {
    await report({ state: "done", step: "built (not deployed)", finishedAt: new Date().toISOString(), concerts })
    console.log(`\nBuilt ${concerts} concerts into ${path.relative(root, out)}/ — not deployed.`)
    return
  }

  if (args.has("--set-password")) {
    const password = process.env.PUBLISH_PASSWORD ?? (await askHidden("Password for the published site: "))
    if (password.length < 8) throw new Error("Use at least 8 characters.")
    const hash = createHash("sha256").update(password, "utf8").digest("hex")
    await report({ step: "set password" })
    netlify(["env:set", "PUBLISH_PASSWORD_HASH", hash])
  }

  await report({ step: "deploy" })
  const draft = args.has("--draft")
  const json = netlify(["deploy", "--no-build", `--dir=${path.relative(root, out)}`, ...(draft ? [] : ["--prod"]), "--json", "--message", `Concert Vault snapshot (${concerts} concerts)`], true)
  const result = JSON.parse(json.slice(json.indexOf("{"))) as { url?: string; deploy_url?: string }
  if (draft) {
    await report({ state: "done", step: "draft deployed", finishedAt: new Date().toISOString(), concerts })
    console.log(`\n✓ Draft with ${concerts} concerts: ${result.deploy_url} (the live site is unchanged)`)
    return
  }
  const url = result.url ?? result.deploy_url
  await report({ state: "done", step: "published", finishedAt: new Date().toISOString(), url, concerts })
  console.log(`\n✓ Published ${concerts} concerts: ${url}`)
  if (!args.has("--set-password") && !previous.url) console.log("  First time? Set a password: pnpm publish:site --set-password (the site refuses everyone until then).")
}

main().catch(async (error: Error) => {
  await report({ state: "failed", error: error.message, finishedAt: new Date().toISOString() }).catch(() => undefined)
  console.error(`\n✗ ${error.message}`)
  process.exit(1)
})
