// Browser store for friend picks (research F3): localStorage, shared by every component through
// useSyncExternalStore, kept in sync across tabs by the `storage` event. If storage is blocked
// (private mode, settings), picks live in memory for this page and `persistent` is false.

import { addPick, parsePicks, PICKS_KEY, PICKS_NAME_KEY, removePick, serializePicks, type Pick } from "./picks.ts"

const listeners = new Set<() => void>()
let memory: string | null = null
let persistent = true
let cachedRaw: string | null | undefined
let cached: Pick[] = []
const EMPTY: Pick[] = []

function readRaw(): string | null {
  try {
    return window.localStorage.getItem(PICKS_KEY)
  } catch {
    persistent = false
    return memory
  }
}

function write(picks: Pick[]) {
  const raw = picks.length ? serializePicks(picks) : null
  memory = raw
  try {
    if (raw) window.localStorage.setItem(PICKS_KEY, raw)
    else window.localStorage.removeItem(PICKS_KEY)
  } catch {
    persistent = false
  }
  for (const l of listeners) l()
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  const onStorage = (e: StorageEvent) => {
    if (e.key === PICKS_KEY || e.key === null) listener()
  }
  window.addEventListener("storage", onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener("storage", onStorage)
  }
}

export function getSnapshot(): Pick[] {
  const raw = readRaw()
  if (raw !== cachedRaw) {
    cachedRaw = raw
    cached = parsePicks(raw)
  }
  return cached
}

export const getServerSnapshot = (): Pick[] => EMPTY

export const isPersistent = () => persistent

export function add(pick: Pick) {
  write(addPick(getSnapshot(), pick))
}

export function remove(id: string) {
  write(removePick(getSnapshot(), id))
}

export function clear() {
  write([])
}

export function rememberedName(): string {
  if (typeof window === "undefined") return ""
  try {
    return window.localStorage.getItem(PICKS_NAME_KEY) ?? ""
  } catch {
    return ""
  }
}

export function rememberName(name: string) {
  try {
    window.localStorage.setItem(PICKS_NAME_KEY, name)
  } catch {
    // Not remembered; the friend types it again next time.
  }
}
