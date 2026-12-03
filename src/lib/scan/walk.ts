// Read-only folder walker (FR-012, Principle IV): opendir + stat only, never a write API.

import { opendir, stat } from "node:fs/promises"
import path from "node:path"
import { classify, isIgnoredFile, isIgnoredFolder } from "./media-types.ts"
import type { DirNode } from "./recognize.ts"

export type Skipped = { path: string; reason: string }
export type WalkResult = { root: DirNode; skipped: Skipped[]; complete: boolean; files: number }

type WalkOptions = { signal?: AbortSignal; onProgress?: (files: number) => void; onDir?: (relPath: string) => void }

function reasonOf(error: unknown): string {
  const code = (error as NodeJS.ErrnoException)?.code
  if (code === "EACCES" || code === "EPERM") return "permission"
  if (code === "ENOENT") return "vanished"
  return "unreadable"
}

/** Builds the tree of media and image files under `rootPath`. Hidden entries and symlinks are skipped. */
export async function walkSource(rootPath: string, options: WalkOptions = {}): Promise<WalkResult> {
  const skipped: Skipped[] = []
  let files = 0
  let complete = true

  async function walkDir(abs: string, relPath: string, name: string): Promise<DirNode> {
    const node: DirNode = { name, relPath, files: [], dirs: [] }
    options.onDir?.(relPath)
    if (options.signal?.aborted) {
      complete = false
      return node
    }
    let dir
    try {
      dir = await opendir(abs)
    } catch (error) {
      skipped.push({ path: relPath || ".", reason: reasonOf(error) })
      if (!relPath) complete = false // the root itself couldn't be read
      return node
    }
    const subdirs: string[] = []
    for await (const entry of dir) {
      if (entry.name.startsWith(".") || entry.isSymbolicLink()) continue
      const childRel = relPath ? `${relPath}/${entry.name}` : entry.name
      if (entry.isDirectory()) {
        if (!isIgnoredFolder(entry.name)) subdirs.push(entry.name)
      } else if (entry.isFile()) {
        const kind = classify(entry.name)
        if (kind === "other" || isIgnoredFile(entry.name)) continue
        try {
          const info = await stat(path.join(abs, entry.name))
          node.files.push({ name: entry.name, relPath: childRel, size: info.size, mtimeMs: info.mtimeMs })
          files++
          if (files % 500 === 0) options.onProgress?.(files)
        } catch (error) {
          skipped.push({ path: childRel, reason: reasonOf(error) })
        }
      }
    }
    node.files.sort((a, b) => a.name.localeCompare(b.name))
    subdirs.sort((a, b) => a.localeCompare(b))
    for (const sub of subdirs) {
      node.dirs.push(await walkDir(path.join(abs, sub), relPath ? `${relPath}/${sub}` : sub, sub))
    }
    return node
  }

  const root = await walkDir(rootPath, "", path.basename(rootPath))
  if (options.signal?.aborted) complete = false
  return { root, skipped, complete, files }
}
