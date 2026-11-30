"use client"

import { Globe, ListChecks, Upload } from "lucide-react"
import { useFormatter, useTranslations } from "next-intl"
import { useEffect, useState, useTransition } from "react"
import { getPublishStatus, startPublish } from "@/actions/publish"
import { SettingsGroup, SettingsRow } from "@/components/SettingsGroup"
import { Button } from "@/components/ui/Button"
import type { PublishStatus } from "@/lib/publish/status"
import styles from "./PublishPanel.module.scss"

// Settings → Publish to the web (FR-058–FR-062): the site, its last publication and "Publish now";
// before the site is linked, the one-time setup steps instead.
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

  if (!status.linked) {
    return (
      <SettingsGroup id="publish-setup" icon={ListChecks} tone={5} title={t("setupTitle")} description={t("setupDescription")}>
        <ol className={styles.publish__steps}>
          <li className={styles.publish__step}>{t("setup1")}</li>
          <li className={styles.publish__step}>
            <span>
              {t("setup2")} <code className={styles.publish__code}>pnpm publish:site --set-password</code>
            </span>
          </li>
          <li className={styles.publish__step}>{t("setup3")}</li>
        </ol>
      </SettingsGroup>
    )
  }

  const when = status.state === "done" && status.finishedAt ? t("published", { when: format.relativeTime(new Date(status.finishedAt)), count: status.concerts ?? 0 }) : null

  return (
    <SettingsGroup id="publish-site" icon={Globe} tone={5} title={t("siteTitle")} description={t("siteDescription")}>
      <SettingsRow
        label={
          status.url ? (
            <a href={status.url} target="_blank" rel="noreferrer" className={styles.publish__link}>
              {status.url}
            </a>
          ) : (
            t("siteTitle")
          )
        }
        description={when}
        control={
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
        }
      >
        <p className={styles.publish__status} aria-live="polite" data-state={status.state}>
          {running && t("running", { step: status.step ?? "" })}
          {status.state === "failed" && t("failed", { error: status.error ?? "" })}
          {error}
        </p>
      </SettingsRow>
    </SettingsGroup>
  )
}
