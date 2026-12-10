"use client"

import { CloudDownload, KeyRound, Wifi } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useEffect, useState, useTransition } from "react"
import { fetchOnline, saveFanartKey, saveTmdbKey, setOnlineArtwork, type PublicSettings } from "@/actions/online"
import { SettingsGroup, SettingsRow } from "@/components/SettingsGroup"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Field"
import { Switch } from "@/components/ui/Switch"
import type { OnlineJob } from "@/lib/online/fetch"
import styles from "./SettingsView.module.scss"

type SettingsViewProps = { settings: PublicSettings; job: OnlineJob }

// Settings → Covers & band info: the online switch, the optional TMDb key and the fetch job.
export function SettingsView({ settings, job: initialJob }: SettingsViewProps) {
  const t = useTranslations("Settings")
  const tErr = useTranslations("Errors")
  const router = useRouter()
  const [online, setOnline] = useState(settings.onlineArtwork)
  const [key, setKey] = useState("")
  const [keyMessage, setKeyMessage] = useState<string | null>(null)
  const [fanartKey, setFanartKey] = useState("")
  const [fanartMessage, setFanartMessage] = useState<string | null>(null)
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
    <div className={styles.settings__groups}>
      <SettingsGroup id="online" icon={Wifi} tone={3} title={t("onlineTitle")} description={t("onlineGroupDescription")}>
        <SettingsRow>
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
        </SettingsRow>

        <SettingsRow label={t("tmdbLabel")} description={settings.hasTmdbKey ? t("tmdbSet") : t("tmdbHint")}>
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
              aria-label={t("tmdbLabel")}
              placeholder={settings.hasTmdbKey ? t("tmdbPlaceholderSet") : t("tmdbPlaceholder")}
              value={key}
              onChange={(e) => setKey(e.target.value)}
              disabled={!online}
              className={styles.settings__input}
            />
            <Button type="submit" icon={KeyRound} label={t("saveKey")} variant="secondary" disabled={!online || pending} />
          </form>
          {keyMessage && (
            <p className={styles.settings__note} aria-live="polite">
              {keyMessage}
            </p>
          )}
        </SettingsRow>
        <SettingsRow label={t("fanartLabel")} description={settings.hasFanartKey ? t("fanartSet") : t("fanartHint")}>
          <form
            className={styles.settings__key}
            onSubmit={(e) => {
              e.preventDefault()
              startTransition(async () => {
                const result = await saveFanartKey(fanartKey)
                setFanartMessage(result.ok ? (fanartKey ? t("fanartSaved") : t("keyRemoved")) : tErr(result.error, result.values))
                if (result.ok) {
                  setFanartKey("")
                  router.refresh()
                }
              })
            }}
          >
            <Input
              id="fanart-key"
              type="password"
              autoComplete="off"
              aria-label={t("fanartLabel")}
              placeholder={settings.hasFanartKey ? t("tmdbPlaceholderSet") : t("fanartPlaceholder")}
              value={fanartKey}
              onChange={(e) => setFanartKey(e.target.value)}
              disabled={!online}
              className={styles.settings__input}
            />
            <Button type="submit" icon={KeyRound} label={t("saveKey")} variant="secondary" disabled={!online || pending} />
          </form>
          {fanartMessage && (
            <p className={styles.settings__note} aria-live="polite">
              {fanartMessage}
            </p>
          )}
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup id="fetch" icon={CloudDownload} tone={3} title={t("fetchTitle")} description={settings.hasTmdbKey ? t("fetchWithTmdb") : t("fetchWithoutTmdb")}>
        <SettingsRow
          description={online ? t("fetchDescription") : t("fetchNeedsOnline")}
          control={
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
          }
        >
          {error && <p className={styles.settings__error}>{error}</p>}
          {job.state === "running" && (
            <div className={styles.settings__progress} aria-live="polite">
              <progress value={job.total ? job.done : undefined} max={job.total || undefined} className={styles.settings__bar} aria-label={t("fetchLabel")} />
              <p className={styles.settings__note}>{t("progress", { done: job.done, total: job.total, current: job.current ?? "" })}</p>
            </div>
          )}
          {job.state === "failed" && <p className={styles.settings__error}>{t("fetchFailed", { error: job.error ?? "" })}</p>}
          {job.state === "done" && (
            <div className={styles.settings__result}>
              <p className={styles.settings__note}>{t("lastRun")}</p>
              <dl className={styles.settings__stats}>
                <div className={styles.settings__stat}>
                  <dt>{t("resultCovers")}</dt>
                  <dd>{job.covers}</dd>
                </div>
                <div className={styles.settings__stat}>
                  <dt>{t("resultBands")}</dt>
                  <dd>{job.bands}</dd>
                </div>
                <div className={styles.settings__stat}>
                  <dt>{t("resultImages")}</dt>
                  <dd>{job.images ?? 0}</dd>
                </div>
                <div className={styles.settings__stat}>
                  <dt>{t("resultNotFound")}</dt>
                  <dd>{job.notFound}</dd>
                </div>
              </dl>
            </div>
          )}
        </SettingsRow>
      </SettingsGroup>
    </div>
  )
}
