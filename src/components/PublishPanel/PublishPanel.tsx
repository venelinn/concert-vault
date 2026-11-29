"use client"

import { Globe, Upload } from "lucide-react"
import { useFormatter, useTranslations } from "next-intl"
import { useEffect, useState, useTransition } from "react"
import { getPublishStatus, startPublish } from "@/actions/publish"
import { Button } from "@/components/ui/Button"
import { Section } from "@/components/ui/Section"
import type { PublishStatus } from "@/lib/publish/status"
import styles from "./PublishPanel.module.scss"

// Read-only web copy (FR-058–FR-062): last publication, "Publish now", one-time setup steps.
export function PublishPanel({ initial }: { initial: PublishStatus }) {
  const t = useTranslations("Publish")
  const tErr = useTranslations("Errors")
  const format = useFormatter()
  const [status, setStatus] = useState(initial)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const running = status.state === "running"

  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => void getPublishStatus().then(setStatus), 2000)
    return () => clearInterval(timer)
  }, [running])

  return (
    <Section id="publish" title={t("title")}>
      <div className={styles.publish}>
        <p className={styles.publish__text}>{t("description")}</p>
        {status.url && (
          <p className={styles.publish__text}>
            <Globe className={styles.publish__icon} aria-hidden="true" />
            <a href={status.url} target="_blank" rel="noreferrer" className={styles.publish__link}>
              {status.url}
            </a>
            {status.state === "done" && status.finishedAt && (
              <span className={styles.publish__meta}> · {t("published", { when: format.relativeTime(new Date(status.finishedAt)), count: status.concerts ?? 0 })}</span>
            )}
          </p>
        )}
        <p className={styles.publish__status} aria-live="polite" data-state={status.state}>
          {running && t("running", { step: status.step ?? "" })}
          {status.state === "failed" && t("failed", { error: status.error ?? "" })}
          {error}
        </p>
        {status.linked ? (
          <Button
            icon={Upload}
            label={running ? t("publishing") : t("publishNow")}
            variant="primary"
            disabled={pending || running}
            onClick={() =>
              startTransition(async () => {
                const result = await startPublish()
                if (!result.ok) return setError(tErr(result.error, result.values))
                setError(null)
                setStatus({ ...status, state: "running", step: "snapshot", startedAt: new Date().toISOString() })
              })
            }
          />
        ) : (
          <ol className={styles.publish__steps}>
            <li>{t("setup1")}</li>
            <li>
              <code>pnpm publish:site --set-password</code> — {t("setup2")}
            </li>
            <li>{t("setup3")}</li>
          </ol>
        )}
      </div>
    </Section>
  )
}
