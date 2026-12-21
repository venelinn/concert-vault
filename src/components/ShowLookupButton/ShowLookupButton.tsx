"use client"

import { Search } from "lucide-react"
import { useTranslations } from "next-intl"
import { useState, useTransition } from "react"
import { lookUpShowDescriptions } from "@/actions/shows"
import { Button } from "@/components/ui/Button"
import styles from "./ShowLookupButton.module.scss"

// "Look up descriptions" (spec 013, editing only): fills the show's and episodes' empty descriptions
// from TMDb, then says how many were added.
export function ShowLookupButton({ showId }: { showId: string }) {
  const t = useTranslations("Documentaries")
  const tErr = useTranslations("Errors")
  const [message, setMessage] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const run = () =>
    startTransition(async () => {
      const result = await lookUpShowDescriptions(showId)
      if (!result.ok) return setMessage(tErr(result.error, result.values))
      setMessage(result.found ? t("lookUpDone", { count: result.filled }) : t("lookUpNotFound"))
    })
  return (
    <span className={styles.lookup}>
      <Button icon={Search} label={t("lookUp")} variant="ghost" size="sm" loading={pending} onClick={run} />
      {message && (
        <span className={styles.lookup__message} role="status">
          {message}
        </span>
      )}
    </span>
  )
}
