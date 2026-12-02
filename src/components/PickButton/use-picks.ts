"use client"

import { useSyncExternalStore } from "react"
import { getServerSnapshot, getSnapshot, subscribe } from "@/lib/picks/store"

/** The friend's picks (published copy only). Empty during prerender, filled after hydration. */
export function usePicks() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}
