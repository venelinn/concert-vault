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

export async function startPublish(): Promise<Result> {
  const status = readPublishStatus(dataDir(), process.cwd())
  if (status.state === "running") return err("publishRunning")
  if (!status.linked) return err("publishNotLinked")
  const log = openSync(path.join(dataDir(), "publish.log"), "w")
  const child = spawn(process.execPath, ["--no-warnings=ExperimentalWarning", "scripts/publish.ts", "--from-app"], {
    cwd: process.cwd(),
    detached: true,
    stdio: ["ignore", log, log],
    env: { ...process.env, CONCERT_VAULT_DATA_DIR: dataDir() },
  })
  child.unref()
  return ok()
}
