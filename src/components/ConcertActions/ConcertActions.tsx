"use client"

import { CircleAlert, CircleCheck, CloudDownload, FolderDown, ListMusic, LoaderCircle, Wrench, type LucideIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useState, useTransition } from "react"
import { fetchOnline } from "@/actions/online"
import { saveToFolder } from "@/actions/sidecar"
import { FixModal } from "@/components/FixModal"
import { Button } from "@/components/ui/Button"
import type { OnlineJob } from "@/lib/online/fetch"
import styles from "./ConcertActions.module.scss"

type ConcertActionsProps = {
  concertId: string
  onlineEnabled: boolean
  coverQuery: string
  artist: string
  /** Title (or venue) and year, shown in Fix details & artwork. */
  show?: string | null
  year?: string | null
  /** The concert's Chapters page, when it has a video long enough to split into songs. */
  chaptersHref?: string
}

/** Result line after an action: working (spinner), done (green ✓), nothing found (amber), failed (red). */
type Tone = "busy" | "success" | "warning" | "error"
type Message = { tone: Tone; text: string }
const TONE_ICON: Record<Tone, LucideIcon> = { busy: LoaderCircle, success: CircleCheck, warning: CircleAlert, error: CircleAlert }

// Hero actions: "Find cover & info" (FR-050/FR-053), "Save to folder" (FR-055) and "Chapters".
export function ConcertActions({ concertId, onlineEnabled, coverQuery, artist, show, year, chaptersHref }: ConcertActionsProps) {
  const t = useTranslations("Concert")
  const tErr = useTranslations("Errors")
  const router = useRouter()
  const [message, setMessage] = useState<Message | null>(null)
  const [pending, startTransition] = useTransition()
  const [running, setRunning] = useState<"find" | "save" | null>(null)
  const [fixOpen, setFixOpen] = useState(false)

  const find = () =>
    startTransition(async () => {
      setRunning("find")
      setMessage({ tone: "busy", text: t("finding") })
      try {
        const result = await fetchOnline({ concertId })
        if (!result.ok) return setMessage({ tone: "error", text: tErr(result.error, result.values) })
        for (;;) {
          await new Promise((r) => setTimeout(r, 800))
          const job = (await (await fetch("/api/online/status", { cache: "no-store" })).json()) as OnlineJob
          if (job.state === "running") continue
          if (job.state === "failed") setMessage({ tone: "error", text: t("findFailed") })
          else if (job.covers > 0 || job.bands > 0) setMessage({ tone: "success", text: t("found") })
          else setMessage({ tone: "warning", text: t("notFound") })
          router.refresh()
          return
        }
      } catch {
        setMessage({ tone: "error", text: t("findFailed") })
      } finally {
        setRunning(null)
      }
    })

  const save = () =>
    startTransition(async () => {
      setRunning("save")
      setMessage({ tone: "busy", text: t("saving") })
      try {
        const result = await saveToFolder(concertId)
        if (!result.ok) return setMessage({ tone: "error", text: tErr(result.error, result.values) })
        const written = result.outcomes.filter((o) => o.result === "written").length
        const skipped = result.outcomes.filter((o) => o.result === "skipped-not-ours").length
        setMessage({ tone: written > 0 ? "success" : "warning", text: t("saved", { written, skipped }) })
      } finally {
        setRunning(null)
      }
    })

  const shown = message ?? (onlineEnabled ? null : { tone: "warning" as const, text: t("onlineOffHint") })
  const Icon = shown ? TONE_ICON[shown.tone] : null

  return (
    <div className={styles.actions}>
      <Button icon={CloudDownload} label={t("findOnline")} variant="outline" size="sm" isRounded loading={running === "find"} disabled={!onlineEnabled || pending} onClick={find} />
      <Button icon={FolderDown} label={t("saveToFolder")} variant="outline" size="sm" isRounded loading={running === "save"} disabled={pending} onClick={save} />
      <Button icon={Wrench} label={t("fix")} variant="outline" size="sm" isRounded onClick={() => setFixOpen(true)} />
      {chaptersHref && <Button icon={ListMusic} label={t("chapters")} variant="outline" size="sm" isRounded href={chaptersHref} />}
      {fixOpen && (
        <FixModal concertId={concertId} open={fixOpen} onClose={() => setFixOpen(false)} onlineEnabled={onlineEnabled} coverQuery={coverQuery} artist={artist} show={show} year={year} />
      )}
      {/* Always mounted, so screen readers announce each new result. */}
      <span className={styles.actions__note} data-tone={shown?.tone} role="status">
        {shown && Icon && (
          <>
            <Icon className={styles["actions__note-icon"]} aria-hidden="true" />
            {shown.text}
          </>
        )}
      </span>
    </div>
  )
}
