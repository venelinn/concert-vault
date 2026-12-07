"use server"

// Settings → Publish (FR-058, T116): runs the same pipeline as `pnpm publish:site`, in the background.

import { spawn } from "node:child_process"
import { openSync } from "node:fs"
import path from "node:path"
import { dataDir } from "@/lib/db/connection"
import { readPublishStatus, type PublishStatus } from "@/lib/publish/status"
import { err, ok, type Result } from "@/lib/result"

export async function getPublishStatus(): Promise<PublishStatus> {
  return readPublishStatus(dataDir(), process.cwd())
}

/**
 * The environment for the publish run, without what the running app (often `next dev`) set for
 * itself: a production build that inherits NODE_ENV=development or the dev server's internal
 * variables crashes ("Cannot read properties of null (reading 'useContext')").
 */
function buildEnv(env: NodeJS.ProcessEnv): Record<string, string | undefined> {
  const clean: Record<string, string | undefined> = {}
  for (const [key, value] of Object.entries(env)) {
    if (key === "NODE_ENV" || key === "PORT" || key.startsWith("__NEXT") || key.startsWith("NEXT_PRIVATE") || key === "NEXT_RUNTIME" || key.startsWith("TURBOPACK")) continue
    clean[key] = value
  }
  return clean
}

export async function startPublish(): Promise<Result> {
  const status = readPublishStatus(dataDir(), process.cwd())
  if (status.state === "running") return err("publishRunning")
  if (!status.linked) return err("publishNotLinked")
  const log = openSync(path.join(dataDir(), "publish.log"), "w")
  const child = spawn(process.execPath, ["--no-warnings=ExperimentalWarning", "scripts/publish.ts", "--from-app"], {
    cwd: process.cwd(),
    detached: true,
    stdio: ["ignore", log, log],
    env: { ...buildEnv(process.env), CONCERT_VAULT_DATA_DIR: dataDir() } as unknown as NodeJS.ProcessEnv,
  })
  child.unref()
  return ok()
}
