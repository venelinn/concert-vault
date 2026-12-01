// Where a file on the Mac sits on the NAS (spec 003, research N2): sources the Mac reads from a
// mounted SMB share map to "<share>/<path inside the share>", which the TV opens over WebDAV.

import { execFile } from "node:child_process"
import path from "node:path"
import { promisify } from "node:util"

const run = promisify(execFile)

/** One SMB mount: the share's name on the NAS and where the Mac mounted it. */
export type SmbMount = { share: string; mountPoint: string }

// "//user@host/share on /Volumes/x (smbfs, nodev, …)": share and mount point may contain spaces,
// shares are URL-encoded by macOS ("My%20Share").
const MOUNT_LINE = /^\/\/[^/]+\/(.+?) on (\/.+) \(smbfs[,)]/

/** The SMB mounts in `mount` output; other filesystems are ignored. */
export function parseMounts(output: string): SmbMount[] {
  const mounts: SmbMount[] = []
  for (const line of output.split("\n")) {
    const m = MOUNT_LINE.exec(line.trim())
    if (!m) continue
    let share = m[1]
    try {
      share = decodeURIComponent(share)
    } catch {
      // Keep it as written.
    }
    mounts.push({ share, mountPoint: m[2] })
  }
  return mounts
}

/** The Mac's current SMB mounts. */
export async function readMounts(): Promise<SmbMount[]> {
  try {
    const { stdout } = await run("/sbin/mount", [], { timeout: 5000 })
    return parseMounts(stdout)
  } catch {
    return []
  }
}

/**
 * "<share>/<path>" for an absolute path on the Mac, or null when it isn't on an SMB mount (for example
 * a USB drive on the Mac). The deepest mount point containing the path wins.
 */
export function nasLocation(absolutePath: string, mounts: SmbMount[]): string | null {
  const file = path.resolve(absolutePath)
  let best: SmbMount | null = null
  for (const m of mounts) {
    const inside = file === m.mountPoint || file.startsWith(m.mountPoint.endsWith("/") ? m.mountPoint : m.mountPoint + "/")
    if (inside && (!best || m.mountPoint.length > best.mountPoint.length)) best = m
  }
  if (!best) return null
  const rest = path.relative(best.mountPoint, file).split(path.sep).join("/")
  return rest ? `${best.share}/${rest}` : best.share
}
