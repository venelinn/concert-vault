"use client"

import { usePathname, useRouter } from "next/navigation"
import { useTransition } from "react"
import { serializeCatalogState, type CatalogState } from "@/lib/search/url-state"

/** Replaces the catalog URL with `state` + `next` (back to page 1, no scroll jump). */
export function useCatalogGo(state: CatalogState) {
  const router = useRouter()
  const pathname = usePathname()
  const [, startTransition] = useTransition()
  return (next: Partial<CatalogState>) => {
    const query = serializeCatalogState({ ...state, ...next, page: 1 })
    startTransition(() => router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false }))
  }
}
