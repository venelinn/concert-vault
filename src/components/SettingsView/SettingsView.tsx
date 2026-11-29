"use client"

import { CloudDownload, KeyRound } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useEffect, useState, useTransition } from "react"
import { fetchOnline, saveTmdbKey, setOnlineArtwork, type PublicSettings } from "@/actions/online"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Field"
import { Heading } from "@/components/ui/Heading"
import { Section } from "@/components/ui/Section"
import { Switch } from "@/components/ui/Switch"
import type { OnlineJob } from "@/lib/online/fetch"
import styles from "./SettingsView.module.scss"

type SettingsViewProps = { settings: PublicSettings; job: OnlineJob }

export function SettingsView({ settings, job: initialJob }: SettingsViewProps) {
  const t = useTranslations("Settings")
  const tErr = useTranslations("Errors")
  const router = useRouter()
  const [online, setOnline] = useState(settings.onlineArtwork)
  const [key, setKey] = useState("")
  const [keyMessage, setKeyMessage] = useState<string | null>(null)
  const [job, setJob] = useState(initialJob)
  const [polling, setPolling] = useState(initialJob.state === "running")
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  useEffect(() => {
    if (!polling) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const tick = async () => {
      const next = (await (await fetch("/api/online/status", { cache: "no-store" })).json()) as OnlineJob
      if (cancelled) return
      setJob(next)
      if (next.state === "running") timer = setTimeout(tick, 1000)
      else {
        setPolling(false)
        router.refresh()
      }
    }
    void tick()
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [polling, router])

  return (
    <div className={styles.settings}>
      <Heading as="h1" size="h1">
        {t("title")}
      </Heading>

      <Section id="online" title={t("onlineTitle")}>
        <Switch
          id="online-artwork"
          label={t("onlineLabel")}
          description={t("onlineDescription")}
          checked={online}
          onChange={(e) => {
            const next = e.target.checked
            setOnline(next)
            startTransition(async () => void (await setOnlineArtwork(next)))
          }}
        />

        <form
          className={styles.settings__key}
          onSubmit={(e) => {
            e.preventDefault()
            startTransition(async () => {
              const result = await saveTmdbKey(key)
              setKeyMessage(result.ok ? (key ? t("keySaved") : t("keyRemoved")) : tErr(result.error, result.values))
              if (result.ok) setKey("")
            })
          }}
        >
          <Input
            id="tmdb-key"
            type="password"
            autoComplete="off"
            label={t("tmdbLabel")}
            hint={settings.hasTmdbKey ? t("tmdbSet") : t("tmdbHint")}
            value={key}
            onChange={(e) => setKey(e.target.value)}
            disabled={!online}
            full
          />
          <Button type="submit" icon={KeyRound} label={t("saveKey")} variant="secondary" disabled={!online || pending} />
          {keyMessage && <p className={styles.settings__note}>{keyMessage}</p>}
        </form>

        <div className={styles.settings__fetch}>
          <Button
            icon={CloudDownload}
            label={t("fetch")}
            variant="primary"
            disabled={!online || pending || job.state === "running"}
            onClick={() =>
              startTransition(async () => {
                const result = await fetchOnline()
                if (result.ok) {
                  setError(null)
                  setPolling(true)
                } else setError(tErr(result.error, result.values))
              })
            }
          />
          <p className={styles.settings__note}>{settings.hasTmdbKey ? t("fetchWithTmdb") : t("fetchWithoutTmdb")}</p>
          {error && <p className={styles.settings__error}>{error}</p>}
          {job.state !== "idle" && (
            <div className={styles.settings__progress} aria-live="polite">
              <progress value={job.total ? job.done : undefined} max={job.total || undefined} className={styles.settings__bar} />
              <p className={styles.settings__note}>
                {job.state === "running"
                  ? t("progress", { done: job.done, total: job.total, current: job.current ?? "" })
                  : t("summary", { covers: job.covers, bands: job.bands, notFound: job.notFound })}
              </p>
            </div>
          )}
        </div>
      </Section>
    </div>
  )
}
