"use client"

import { useEffect } from "react"
import { markViewReady } from "@/lib/view-transition"

// Rendered on the concert page: tells a pending poster → backdrop morph that the page is ready.
export function ViewTransitionTarget() {
  useEffect(() => {
    markViewReady()
  }, [])
  return null
}
