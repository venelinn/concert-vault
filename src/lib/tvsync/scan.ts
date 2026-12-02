// Checks a TV snapshot for anything the home-NAS exception doesn't allow on the NAS (spec 003 SC-007,
// constitution I): Mac folder paths, source/drive names, notes, keys and tokens.

/** Keys that must never appear in the snapshot. */
const SECRET_KEYS = /^(token|tokenHash|token_hash|apiKey|api_key|password|secret|notes|sourceId|sourceName|source_path|path)$/i

export type Leak = { at: string; reason: string }

/**
 * Every leak in [value] (the parsed catalog): strings containing a source path or `/Volumes/`, a source
 * name used as a folder ("/<name>/" — a bare "Unplugged" may be a show's real title), and secret-like
 * keys. [sources] are the Mac's sources (path and name).
 */
export function findLeaks(value: unknown, sources: { path: string; name: string }[]): Leak[] {
  const leaks: Leak[] = []
  const names = sources.map((s) => `/${s.name.trim().toLowerCase()}/`).filter((n) => n.length > 2)
  const walk = (v: unknown, at: string) => {
    // A NAS location is allowed to name NAS folders (home-NAS exception), never a Mac path.
    if (typeof v === "string" && at.endsWith(".location")) {
      if (v.startsWith("/") || v.includes("/Volumes/")) leaks.push({ at, reason: "Mac path in location" })
      return
    }
    if (typeof v === "string") {
      if (v.includes("/Volumes/")) leaks.push({ at, reason: "Mac path" })
      else if (sources.some((s) => s.path && v.includes(s.path))) leaks.push({ at, reason: "source path" })
      else if (names.some((n) => `/${v.toLowerCase()}/`.includes(n) && v.includes("/"))) leaks.push({ at, reason: "source name" })
    } else if (Array.isArray(v)) {
      v.forEach((x, i) => walk(x, `${at}[${i}]`))
    } else if (v && typeof v === "object") {
      for (const [k, x] of Object.entries(v)) {
        if (SECRET_KEYS.test(k)) leaks.push({ at: `${at}.${k}`, reason: "forbidden key" })
        walk(x, `${at}.${k}`)
      }
    }
  }
  walk(value, "$")
  return leaks
}
