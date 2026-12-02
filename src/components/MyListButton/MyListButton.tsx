"use client"

import { Check, Plus } from "lucide-react"
import { useTranslations } from "next-intl"
import { useState, useTransition } from "react"
import { setInMyList } from "@/actions/watchlist"
import { Button } from "@/components/ui/Button"
import styles from "./MyListButton.module.scss"

type MyListButtonProps = {
  concertId: string
  inList: boolean
  /** "full": labelled button (concert page); "compact": icon-only (poster cards). */
  appearance?: "full" | "compact"
  className?: string
}

// My list toggle (spec 002 US2). Optimistic: flips at once, rolls back with a message if saving fails.
export function MyListButton({ concertId, inList, appearance = "full", className }: MyListButtonProps) {
  const t = useTranslations("MyList")
  const tErr = useTranslations("Errors")
  const [on, setOn] = useState(inList)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const toggle = () => {
    const next = !on
    setOn(next)
    setError(null)
    startTransition(async () => {
      const result = await setInMyList({ concertId, inList: next })
      if (!result.ok) {
        setOn(!next)
        setError(tErr(result.error, result.values))
      }
    })
  }

  // A toggle keeps one name; aria-pressed carries the state.
  const compact = appearance === "compact"

  return (
    <div className={[styles["my-list"], compact && styles["my-list--compact"], className].filter(Boolean).join(" ")}>
      <Button
        icon={on ? Check : Plus}
        label={compact ? undefined : t("label")}
        ariaLabel={compact ? t("label") : undefined}
        variant={compact ? "overlay" : "secondary"}
        size={compact ? "sm" : "md"}
        isRounded
        aria-pressed={on}
        disabled={pending}
        onClick={toggle}
      />
      {error && (
        <span className={styles["my-list__error"]} role="status">
          {error}
        </span>
      )}
    </div>
  )
}
