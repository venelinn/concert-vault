"use client"

import { Check, Plus } from "lucide-react"
import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/Button"
import { add, remove } from "@/lib/picks/store"
import { usePicks } from "./use-picks"

type PickButtonProps = {
  concertId: string
  /** "Band — Show (Year)", kept with the pick so the list reads well on its own. */
  title: string
  bytes: number
  /** "full": labelled button (concert page); "compact": icon-only (poster cards). */
  appearance?: "full" | "compact"
}

// "Add to my picks" toggle on the published copy (spec 004 FR-001). Local only, so it flips at once.
export function PickButton({ concertId, title, bytes, appearance = "full" }: PickButtonProps) {
  const t = useTranslations("Picks")
  const picked = usePicks().some((p) => p.id === concertId)
  const compact = appearance === "compact"
  const toggle = () => (picked ? remove(concertId) : add({ id: concertId, title, bytes, added: new Date().toISOString() }))

  return (
    <Button
      icon={picked ? Check : Plus}
      label={compact ? undefined : picked ? t("picked") : t("add")}
      ariaLabel={compact ? t("add") : undefined}
      variant={compact ? "overlay" : picked ? "primary" : "secondary"}
      size={compact ? "sm" : "md"}
      isRounded
      aria-pressed={picked}
      onClick={toggle}
    />
  )
}
