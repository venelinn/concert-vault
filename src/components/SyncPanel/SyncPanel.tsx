"use client"

import Link from "next/link"
import { CircleCheck, CircleStop, RefreshCw } from "lucide-react"
import { useRouter } from "next/navigation"
import { useFormatter, useTranslations } from "next-intl"
import { formatConcertDate } from "@/lib/format-date"
import { concertHref } from "@/lib/slug"
import { useEffect, useState, useTransition } from "react"
import { cancelSync, startSync } from "@/actions/sync"
import { Button } from "@/components/ui/Button"
import { Chip } from "@/components/ui/Chip"
import { Heading } from "@/components/ui/Heading"
import type { SyncStatus } from "@/lib/scan/runner"
import styles from "./SyncPanel.module.scss"

export const SYNC_STARTED_EVENT = "cv:sync-started"

/** Starts a sync and tells every SyncPanel on the page to begin polling. */
export async function requestSync(sourceId?: string) {
  const result = await startSync(sourceId ? { sourceId } : {})
  if (result.ok) window.dispatchEvent(new Event(SYNC_STARTED_EVENT))
  return result
}

type SyncPanelProps = {
  initial: SyncStatus | null
  showSyncAll?: boolean
  /** Concerts across all sources, shown at the end of the strip (Sources page). */
  total?: number
}

// Live progress per source, then the summary (FR-010). Polls /api/sync/status every second while running.
export function SyncPanel({ initial, showSyncAll = true, total }: SyncPanelProps) {
  const t = useTranslations("Sync")
  const tErr = useTranslations("Errors")
  const tCommon = useTranslations("Common")
  const format = useFormatter()
  const router = useRouter()
  const [status, setStatus] = useState(initial)
  const [polling, setPolling] = useState(initial?.state === "running")
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  useEffect(() => {
    if (!polling) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const tick = async () => {
      const res = await fetch("/api/sync/status", { cache: "no-store" })
      const next = (await res.json()) as SyncStatus | null
      if (cancelled) return
      setStatus(next)
      if (next?.state === "running") {
        timer = setTimeout(tick, 1000)
      } else {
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

  useEffect(() => {
    const onStart = () => setPolling(true)
    window.addEventListener(SYNC_STARTED_EVENT, onStart)
    return () => window.removeEventListener(SYNC_STARTED_EVENT, onStart)
  }, [])

  const running = status?.state === "running"

  return (
    // Header ("✓ Last sync" … total), then one row per source in shared columns: name, state, added, updated, missing.
    <section className={styles.sync} aria-labelledby="sync-title" aria-live="polite" data-state={running ? "running" : "idle"}>
      <div className={styles.sync__header}>
        <Heading as="h2" size="h5" id="sync-title" className={styles.sync__title}>
          {!running && status && <CircleCheck className={styles.sync__done} aria-hidden="true" />}
          {running ? t("running") : status ? t("lastSync") : t("never")}
        </Heading>
        {running && (
          <Button
            icon={CircleStop}
            label={t("cancel")}
            variant="ghost"
            size="sm"
            disabled={pending}
            onClick={() => startTransition(async () => void (await cancelSync()))}
          />
        )}
        {showSyncAll && !running && (
          <Button
            icon={RefreshCw}
            label={t("syncAll")}
            variant="secondary"
            size="sm"
            disabled={running || pending}
            onClick={() =>
              startTransition(async () => {
                const result = await requestSync()
                setError(result.ok ? null : tErr(result.error, result.values))
              })
            }
          />
        )}
        {total !== undefined && !running && <p className={styles.sync__total}>{t("total", { count: total })}</p>}
      </div>
      {error && <p className={styles.sync__error}>{error}</p>}
      {status && (
        <ul className={styles.sync__sources}>
          {status.sources.map((s) => (
            <li key={`${s.sourceId}-${s.name}`} className={styles.sync__source}>
              <span className={styles.sync__name}>{s.name}</span>
              <Chip tone={s.state === "offline" || s.state === "failed" ? "warning" : s.state === "done" ? "success" : "default"}>{t(`state.${s.state}`)}</Chip>
              {s.state === "running" ? (
                <span className={styles.sync__counts}>{s.total === null ? t("scanning") : t("progress", { found: s.found, total: s.total, added: s.added })}</span>
              ) : s.state === "done" || s.state === "interrupted" ? (
                <>
                  <span className={styles.sync__count}>{t("added", { count: s.added })}</span>
                  <span className={styles.sync__count}>{t("updated", { count: s.updated })}</span>
                  <span className={styles.sync__count}>
                    {s.missing > 0 ? (
                      // What went missing, with a way to remove it (Catalog → files missing).
                      <Link href="/catalog?group=0&view=list&missing=files" className={styles.sync__missing} aria-label={t("missingLink", { count: s.missing })}>
                        {t("missing", { count: s.missing })}
                      </Link>
                    ) : (
                      t("missing", { count: 0 })
                    )}
                  </span>
                </>
              ) : null}
              {s.state === "running" && (
                <div className={styles.sync__live}>
                  <progress
                    className={styles.sync__bar}
                    value={s.total ? s.found : undefined}
                    max={s.total || undefined}
                    aria-label={t("progressLabel", { name: s.name })}
                  />
                  {/* Always there while running, so the row keeps its height between files. */}
                  <p className={styles.sync__current}>
                    <span className={styles.sync__currentLabel}>{s.total === null ? t("scanningFolder") : t("reading")}</span>{" "}
                    {s.current && (
                      <span className={styles.sync__path} title={s.current}>
                        {s.current}
                      </span>
                    )}
                  </p>
                </div>
              )}
              {s.skipped.length > 0 && (
                <details className={styles.sync__skipped}>
                  <summary>{t("skipped", { count: s.skipped.length })}</summary>
                  <ul>
                    {s.skipped.map((k) => (
                      <li key={k.path}>
                        {k.path} — {t(`reason.${k.reason}`)}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
      {status && status.recent.length > 0 && (
        <div className={styles.sync__recent}>
          <Heading as="h3" size="h5">
            {running ? t("justAdded") : t("addedLastSync")}
          </Heading>
          <ul className={styles.sync__recentList}>
            {status.recent.map((c) => (
              <li key={c.id} className={styles.sync__recentItem}>
                <Link href={concertHref(c)} className={styles.sync__recentLink}>
                  {c.artist ?? tCommon("unknownArtist")}
                </Link>
                <span className={styles.sync__counts}>
                  {[formatConcertDate(format, c.date, "short"), c.venue, c.sourceName].filter(Boolean).join(" · ")}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
