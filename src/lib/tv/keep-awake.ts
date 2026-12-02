// Keeps the Mac from idle-sleeping while a TV streams (spec 002 FR-012, research T10). Uses macOS's
// built-in `caffeinate -i` (execFile, no shell); released 2 minutes after the last stream ends, so a
// pause or a seek doesn't flap it. No-op on other platforms.

import { spawn, type ChildProcess } from "node:child_process"

const RELEASE_AFTER_MS = 2 * 60 * 1000

const state = globalThis as unknown as { __cvAwake?: { active: number; child: ChildProcess | null; timer: NodeJS.Timeout | null } }
const s = (state.__cvAwake ??= { active: 0, child: null, timer: null })

function start(): void {
  if (s.child || process.platform !== "darwin") return
  try {
    const child = spawn("/usr/bin/caffeinate", ["-i"], { stdio: "ignore" })
    child.on("error", () => {
      if (s.child === child) s.child = null
    })
    child.on("exit", () => {
      if (s.child === child) s.child = null
    })
    s.child = child
  } catch {
    // Not fatal: the stream still plays, the Mac may just sleep.
  }
}

function stop(): void {
  s.child?.kill()
  s.child = null
}

/** Marks one stream as running; call the returned function exactly once when it ends. */
export function holdAwake(): () => void {
  s.active++
  if (s.timer) {
    clearTimeout(s.timer)
    s.timer = null
  }
  start()
  let released = false
  return () => {
    if (released) return
    released = true
    s.active = Math.max(0, s.active - 1)
    if (s.active === 0) {
      s.timer = setTimeout(() => {
        s.timer = null
        if (s.active === 0) stop()
      }, RELEASE_AFTER_MS)
      s.timer.unref()
    }
  }
}
