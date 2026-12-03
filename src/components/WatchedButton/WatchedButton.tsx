"use client"

import { CircleCheck, Eye } from "lucide-react"
import { useTranslations } from "next-intl"
import { useState, useTransition } from "react"
import { setWatched } from "@/actions/progress"
import { Button } from "@/components/ui/Button"
import { Tooltip } from "@/components/ui/Tooltip"
import styles from "./WatchedButton.module.scss"

type WatchedButtonProps = { concertId: string; watched: boolean }

// Watched toggle on the concert page (spec 002 US5). Optimistic, like My list.
export function WatchedButton({ concertId, watched }: WatchedButtonProps) {
  const t = useTranslations("Watched")
  const [on, setOn] = useState(watched)
  const [error, setError] = useState(false)
  const [pending, startTransition] = useTransition()

  const toggle = () => {
    const next = !on
    setOn(next)
    setError(false)
    startTransition(async () => {
      const result = await setWatched({ concertId, watched: next })
      if (!result.ok) {
        setOn(!next)
        setError(true)
      }
    })
  }

  return (
    <div className={styles.watched}>
      {/* A toggle keeps one name; aria-pressed carries the state. The hover label says what a click does. */}
      <Tooltip label={on ? t("watched") : t("mark")}>
        <Button icon={on ? CircleCheck : Eye} ariaLabel={t("watched")} variant="dark" isRounded aria-pressed={on} disabled={pending} onClick={toggle} />
      </Tooltip>
      {error && (
        <span className={styles.watched__error} role="status">
          {t("failed")}
        </span>
      )}
    </div>
  )
}
