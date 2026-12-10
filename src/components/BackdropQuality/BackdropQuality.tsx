"use client"

import { Check, CircleCheck, Image as ImageIcon, ImageOff, Undo2, Wrench } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useFormatter, useTranslations } from "next-intl"
import { useState, useTransition } from "react"
import { applyBandBackdrop, keepBackdrop } from "@/actions/backdrops"
import { BandArtworkModal } from "@/components/BandArtworkModal"
import { FixModal } from "@/components/FixModal"
import { InfoTip } from "@/components/InfoTip"
import { Button } from "@/components/ui/Button"
import { EmptyState } from "@/components/ui/EmptyState"
import { GradeBadge } from "@/components/ui/GradeBadge"
import { Heading } from "@/components/ui/Heading"
import type { BackdropGrade } from "@/lib/artwork/backdrop-grade"
import type { BackdropBand, BackdropConcert, BackdropItem, BackdropReport } from "@/lib/stats/backdrops"
import styles from "./BackdropQuality.module.scss"

type Filter = "poor" | "soft" | "good" | "all"
const FILTERS: readonly Filter[] = ["poor", "soft", "good", "all"]

type BackdropQualityProps = {
  report: Pick<BackdropReport, "total" | "counts" | "kept" | "ambient" | "bands">
  onlineEnabled: boolean
  /** Editing builds: fix, keep and band actions. */
  editable: boolean
}

type Outcome = { ok: boolean; error?: string; values?: Record<string, string | number> }

/** "poor" covers concerts with no backdrop at all too. */
const inFilter = (grade: BackdropGrade, filter: Filter) => filter === "all" || grade === filter || (filter === "poor" && grade === "none")

// Posters & band info → Backdrop quality (spec 009). The grade tiles are the summary and the quick
// filter at once (Poor · Soft · Good · All). Below, one section per band: its tools (the band's good
// backdrop for all its concerts, Band images) and a grid of image tiles, each with its grade and size,
// why, its concert(s), "Fix artwork" and "Keep this one".
export function BackdropQuality({ report, onlineEnabled, editable }: BackdropQualityProps) {
  const t = useTranslations("Backdrops")
  const tErr = useTranslations("Errors")
  const format = useFormatter()
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<{ text: string; kind: "done" | "error" } | null>(null)
  const [fixing, setFixing] = useState<BackdropConcert | null>(null)
  const poor = report.counts.poor + report.counts.none
  const [filter, setFilter] = useState<Filter>(poor > 0 ? "poor" : report.counts.soft > 0 ? "soft" : "good")

  const countOf = (f: Filter) => (f === "all" ? report.total : f === "poor" ? poor : report.counts[f])
  const percent = (n: number) => format.number(report.total ? n / report.total : 0, { style: "percent", maximumFractionDigits: 0 })

  const run = (key: string, fn: () => Promise<Outcome>, done: (r: Outcome) => string) => {
    setBusy(key)
    setMessage(null)
    startTransition(async () => {
      const r = await fn()
      setBusy(null)
      if (!r.ok) setMessage({ text: tErr(r.error ?? "saveFailed", r.values), kind: "error" })
      else {
        setMessage({ text: done(r), kind: "done" })
        router.refresh()
      }
    })
  }

  const bands = report.bands
    .map((band) => ({ band, items: band.items.filter((i) => inFilter(i.grade, filter)) }))
    .filter((b) => b.items.length > 0)

  const fixButton = (concert: BackdropConcert, variant: "secondary" | "ghost") => (
    <Button icon={Wrench} label={t("fix")} ariaLabel={t("fixFor", { concert: concert.label })} size="sm" variant={variant} disabled={pending} onClick={() => setFixing(concert)} />
  )

  const tile = (item: BackdropItem) => {
    const single = item.concerts.length === 1 ? item.concerts[0] : null
    const keepKey = `keep:${item.key}`
    return (
      <li key={item.key} className={styles.backdrops__cell}>
        <article className={styles.tile} data-grade={item.grade}>
          <div className={styles.tile__media}>
            {item.artwork ? (
              <img src={`/art/${item.artwork.id}/sm?v=${item.artwork.version}`} alt="" className={styles.tile__img} loading="lazy" />
            ) : (
              <div className={styles.tile__empty}>
                <ImageOff aria-hidden="true" />
              </div>
            )}
            <GradeBadge
              grade={item.grade}
              text={item.artwork ? t("size", { width: item.artwork.width, height: item.artwork.height }) : t("gradeShort.none")}
              label={t(`grade.${item.grade}`)}
              className={styles.tile__grade}
            />
            {(item.kept || item.owner === "band") && <span className={styles.tile__flag}>{item.kept ? t("keptFlag") : t("bandFlag")}</span>}
            <div className={styles.tile__caption}>
              {single ? (
                <Link href={single.href} className={styles.tile__title}>
                  {single.label}
                </Link>
              ) : (
                <span className={styles.tile__title}>{t("owner.band", { count: item.concerts.length })}</span>
              )}
            </div>
          </div>
          {item.reasons.length > 0 && (
            <ul className={styles.tile__reasons} aria-label={t("why")}>
              {item.reasons.map((r) => (
                <li key={r} className={styles.tile__reason} data-severity={item.kept ? "kept" : item.grade}>
                  {t(`reason.${r}`)}
                </li>
              ))}
            </ul>
          )}
          {!single && (
            <details className={styles.tile__more}>
              <summary className={styles.tile__toggle}>{t("concerts", { count: item.concerts.length })}</summary>
              <ul className={styles.tile__concerts}>
                {item.concerts.map((c) => (
                  <li key={c.id} className={styles.tile__row}>
                    <Link href={c.href} className={styles.tile__concert}>
                      {c.label}
                    </Link>
                    {editable && fixButton(c, "ghost")}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {editable && (single || item.artwork) && (
            <footer className={styles.tile__actions}>
              {single && fixButton(single, "secondary")}
              {item.artwork && item.kept && (
                <Button
                  icon={Undo2}
                  label={t("undoKeep")}
                  size="sm"
                  variant="ghost"
                  loading={busy === keepKey}
                  disabled={pending}
                  onClick={() => run(keepKey, () => keepBackdrop({ artworkId: item.artwork!.id, kept: false }), () => t("unkept"))}
                />
              )}
              {item.artwork && !item.kept && item.grade !== "good" && (
                <Button
                  icon={Check}
                  label={t("keep")}
                  size="sm"
                  variant="ghost"
                  loading={busy === keepKey}
                  disabled={pending}
                  onClick={() => run(keepKey, () => keepBackdrop({ artworkId: item.artwork!.id, kept: true }), () => t("kept"))}
                />
              )}
            </footer>
          )}
        </article>
      </li>
    )
  }

  const bandTools = (band: BackdropBand, name: string) => (
    <div className={styles.backdrops__tools}>
      {band.bandBackdrop && band.artistKey && band.retarget.length > 0 && (
        <>
          <img src={`/art/${band.bandBackdrop.id}/sm?v=${band.bandBackdrop.version}`} alt={t("bandBackdrop")} className={styles.backdrops__thumb} loading="lazy" />
          <Button
            label={t("useBand", { count: band.retarget.length })}
            size="sm"
            variant="primary"
            isRounded
            loading={busy === `band:${band.artistKey}`}
            disabled={pending}
            onClick={() =>
              run(
                `band:${band.artistKey}`,
                () => applyBandBackdrop({ artistKey: band.artistKey!, artworkId: band.bandBackdrop!.id, concertIds: band.retarget }),
                (r) => t("usedBand", { count: Number((r as { count?: number }).count ?? band.retarget.length) }),
              )
            }
          />
        </>
      )}
      {band.artistKey && <BandArtworkModal artistKey={band.artistKey} name={name} triggerVariant="ghost" />}
    </div>
  )

  return (
    <section id="backdrops" className={styles.backdrops} aria-labelledby="backdrops-title">
      <header className={styles.backdrops__header}>
        <span className={styles.backdrops__icon} aria-hidden="true">
          <ImageIcon />
        </span>
        <div className={styles.backdrops__heading}>
          <Heading as="h2" size="h3" id="backdrops-title">
            {t("title")}
          </Heading>
          <p className={styles.backdrops__description}>{t("description")}</p>
        </div>
        <InfoTip label={t("infoLabel")}>{t("info")}</InfoTip>
      </header>

      <div className={styles.backdrops__filters} role="group" aria-label={t("filter.label")}>
        {FILTERS.map((f) => (
          <button key={f} type="button" className={styles.filter} data-grade={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>
            <span className={styles.filter__name}>
              <span className={styles.filter__dot} aria-hidden="true" />
              {t(`filter.${f}`)}
            </span>
            <span className={styles.filter__count}>{format.number(countOf(f))}</span>
            {f !== "all" && <span className={styles.filter__share}>{percent(countOf(f))}</span>}
            <progress className={styles.filter__meter} max={report.total || 1} value={countOf(f)} aria-hidden="true" />
          </button>
        ))}
      </div>

      <div className={styles.backdrops__status}>
        <p className={styles.backdrops__note}>
          {t("ambient", { count: report.ambient })}
          {report.kept > 0 && ` ${t("keptCount", { count: report.kept })}`}
        </p>
        <p className={styles.backdrops__message} data-kind={message?.kind} aria-live="polite">
          {message?.text}
        </p>
      </div>

      {bands.length === 0 ? (
        <EmptyState icon={CircleCheck} title={t(`empty.${filter}`)} bordered headingLevel="h3" />
      ) : (
        <div className={styles.backdrops__bands}>
          {bands.map(({ band, items }) => {
            const name = band.name || t("unknownBand")
            const headingId = `backdrops-${band.artistKey ?? "none"}`
            const shown = items.reduce((sum, i) => sum + i.concerts.length, 0)
            return (
              <section key={band.artistKey ?? ""} className={styles.backdrops__band} aria-labelledby={headingId}>
                <header className={styles["backdrops__band-head"]}>
                  <div className={styles["backdrops__band-name"]}>
                    <Heading as="h3" size="h4" id={headingId}>
                      {band.slug ? (
                        <Link href={`/artists/${band.slug}`} className={styles.backdrops__link}>
                          {name}
                        </Link>
                      ) : (
                        name
                      )}
                    </Heading>
                    <span className={styles["backdrops__band-count"]}>{t("bandCount", { count: shown })}</span>
                  </div>
                  {editable && filter !== "good" && bandTools(band, name)}
                </header>
                <ul className={styles.backdrops__grid}>{items.map(tile)}</ul>
              </section>
            )
          })}
        </div>
      )}

      {fixing && (
        <FixModal
          key={fixing.id}
          concertId={fixing.id}
          open
          onClose={() => setFixing(null)}
          onlineEnabled={onlineEnabled}
          coverQuery={fixing.coverQuery}
          artist={fixing.artist}
          initialTab="artwork"
        />
      )}
    </section>
  )
}
