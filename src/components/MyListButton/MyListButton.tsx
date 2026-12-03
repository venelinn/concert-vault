"use client"

import { Check, Plus } from "lucide-react"
import { useTranslations } from "next-intl"
import { useState, useTransition } from "react"
import { setInMyList } from "@/actions/watchlist"
import { Button } from "@/components/ui/Button"
import { Tooltip } from "@/components/ui/Tooltip"
import styles from "./MyListButton.module.scss"

type MyListButtonProps = {
  concertId: string
  inList: boolean
  /** "full": round dark icon button with a hover label (concert page); "compact": small, on poster cards. */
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
      {compact ? (
        <Button icon={on ? Check : Plus} ariaLabel={t("label")} variant="overlay" size="sm" isRounded aria-pressed={on} disabled={pending} onClick={toggle} />
      ) : (
        <Tooltip label={on ? t("inList") : t("add")}>
          <Button icon={on ? Check : Plus} ariaLabel={t("label")} variant="dark" isRounded aria-pressed={on} disabled={pending} onClick={toggle} />
        </Tooltip>
      )}
      {error && (
        <span className={styles["my-list__error"]} role="status">
          {error}
        </span>
      )}
    </div>
  )
}
