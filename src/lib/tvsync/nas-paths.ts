// Where a file is on the home file shares (spec 003, research N2): sources the Mac reads from a mounted
// SMB share (the NAS), or keeps in a folder it shares itself (File Sharing, e.g. the 8TB drive), map to
// "<share>/<path inside the share>". The TV finds the server that serves each share and reads it over SMB.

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

/**
 * The folders this Mac shares over SMB, from `sharing -l` ("name: …", "path: …", then an "smb: {…}"
 * block with "shared: 1"). Folders not shared over SMB are left out.
 */
export function parseSharePoints(output: string): SmbMount[] {
  const shares: SmbMount[] = []
  for (const block of output.split(/\n(?=name:)/)) {
    const path_ = /^path:\s+(.+)$/m.exec(block)?.[1]?.trim()
    const smb = /smb:\s*\{([\s\S]*?)\}/.exec(block)?.[1]
    if (!path_ || !smb || !/shared:\s*1/.test(smb)) continue
    const name = /name:\s+(.+)$/m.exec(smb)?.[1]?.trim()
    if (name) shares.push({ share: name, mountPoint: path_ })
  }
  return shares
}

async function lines(cmd: string, args: string[]): Promise<string> {
  try {
    return (await run(cmd, args, { timeout: 5000 })).stdout
  } catch {
    return ""
  }
}

/**
 * The Mac's own disks under /Volumes as shares named after the volume: with File Sharing on, an admin
 * user reaches every disk over SMB by its name (smb://mac/8TB) even when it isn't a listed share
 * point. Network mounts are left out (they are the NAS's shares, above).
 */
export function parseLocalVolumes(output: string): SmbMount[] {
  const volumes: SmbMount[] = []
  for (const line of output.split("\n")) {
    const m = /^\/dev\/\S+ on (\/Volumes\/([^/]+?)) \((?!smbfs|afpfs|nfs|webdav)([^,)]+)/.exec(line.trim())
    if (m && !/^com\.apple\./.test(m[2])) volumes.push({ share: m[2], mountPoint: m[1] })
  }
  return volumes
}

/** Everything a TV can reach by share name: SMB mounts (NAS), shared folders, the Mac's own disks. */
export async function readMounts(): Promise<SmbMount[]> {
  const [mounts, shares] = await Promise.all([lines("/sbin/mount", []), lines("/usr/sbin/sharing", ["-l"])])
  return [...parseMounts(mounts), ...parseSharePoints(shares), ...parseLocalVolumes(mounts)]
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
