"use client"

import { CloudDownload, FolderDown, Wrench } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useState, useTransition } from "react"
import { fetchOnline } from "@/actions/online"
import { saveToFolder } from "@/actions/sidecar"
import { FixModal } from "@/components/FixModal"
import { Button } from "@/components/ui/Button"
import type { OnlineJob } from "@/lib/online/fetch"
import styles from "./ConcertActions.module.scss"

type ConcertActionsProps = { concertId: string; onlineEnabled: boolean; coverQuery: string; artist: string }

// Hero actions: "Find cover & info" (FR-050/FR-053) and "Save to folder" (FR-055).
export function ConcertActions({ concertId, onlineEnabled, coverQuery, artist }: ConcertActionsProps) {
  const t = useTranslations("Concert")
  const tErr = useTranslations("Errors")
  const router = useRouter()
  const [message, setMessage] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const [fixOpen, setFixOpen] = useState(false)

  const find = () =>
    startTransition(async () => {
      const result = await fetchOnline({ concertId })
      if (!result.ok) return setMessage(tErr(result.error, result.values))
      setMessage(t("finding"))
      for (;;) {
        await new Promise((r) => setTimeout(r, 800))
        const job = (await (await fetch("/api/online/status", { cache: "no-store" })).json()) as OnlineJob
        if (job.state !== "running") {
          setMessage(job.covers > 0 || job.bands > 0 ? t("found") : t("notFound"))
          router.refresh()
          return
        }
      }
    })

  const save = () =>
    startTransition(async () => {
      const result = await saveToFolder(concertId)
      if (!result.ok) return setMessage(tErr(result.error, result.values))
      const written = result.outcomes.filter((o) => o.result === "written").length
      const skipped = result.outcomes.filter((o) => o.result === "skipped-not-ours").length
      setMessage(t("saved", { written, skipped }))
    })

  return (
    <div className={styles.actions}>
      <Button icon={CloudDownload} label={t("findOnline")} variant="overlay" size="sm" isRounded disabled={!onlineEnabled || pending} onClick={find} />
      <Button icon={FolderDown} label={t("saveToFolder")} variant="overlay" size="sm" isRounded disabled={pending} onClick={save} />
      <Button icon={Wrench} label={t("fix")} variant="overlay" size="sm" isRounded onClick={() => setFixOpen(true)} />
      {fixOpen && (
        <FixModal concertId={concertId} open={fixOpen} onClose={() => setFixOpen(false)} onlineEnabled={onlineEnabled} coverQuery={coverQuery} artist={artist} />
      )}
      {(message || !onlineEnabled) && (
        <span className={styles.actions__note} aria-live="polite">
          {message ?? t("onlineOffHint")}
        </span>
      )}
    </div>
  )
}
