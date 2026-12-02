// Status of the last `pnpm publish:site` run (written by scripts/publish.ts to data/publish.json).

import { existsSync, readFileSync } from "node:fs"
import path from "node:path"

export type PublishStatus = {
  state: "never" | "running" | "done" | "failed"
  step: string | null
  startedAt: string | null
  finishedAt: string | null
  url: string | null
  concerts: number | null
  error: string | null
  /** This project folder is linked to a Netlify site (`.netlify/state.json`). */
  linked: boolean
}

const STALE_MS = 30 * 60 * 1000

export function readPublishStatus(dataDir: string, projectRoot: string): PublishStatus {
  const linked = existsSync(path.join(projectRoot, ".netlify", "state.json"))
  const file = path.join(dataDir, "publish.json")
  const base: PublishStatus = { state: "never", step: null, startedAt: null, finishedAt: null, url: null, concerts: null, error: null, linked }
  if (!existsSync(file)) return base
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as Partial<PublishStatus>
    const status: PublishStatus = { ...base, ...raw, linked }
    // A run that died without reporting (closed terminal, crash) must not block "Publish now".
    if (status.state === "running" && status.startedAt && Date.now() - Date.parse(status.startedAt) > STALE_MS) {
      return { ...status, state: "failed", error: status.error ?? "interrupted" }
    }
    return status
  } catch {
    return base
  }
}
