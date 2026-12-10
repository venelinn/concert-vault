"use client"

import { Check, CircleCheck, ImageOff, Wrench } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useState, useTransition } from "react"
import { keepBackdrop, applyBandBackdrop } from "@/actions/backdrops"
import { BandArtworkModal } from "@/components/BandArtworkModal"
import { FixModal } from "@/components/FixModal"
import { Button } from "@/components/ui/Button"
import { EmptyState } from "@/components/ui/EmptyState"
import { GradeBadge } from "@/components/ui/GradeBadge"
import { Heading } from "@/components/ui/Heading"
import type { BackdropBand, BackdropConcert, BackdropItem } from "@/lib/stats/backdrops"
import styles from "./BackdropQueue.module.scss"

type BackdropQueueProps = {
  bands: BackdropBand[]
  toFix: number
  onlineEnabled: boolean
}

type Outcome = { ok: boolean; error?: string; values?: Record<string, string | number> }

// The backdrop fix queue (spec 009): one section per band, worst first. A band section can put the band's
// good backdrop behind all its listed concerts at once, or open Band images; each card is one image in use
// (or none) with why it's graded low, its concerts, "Fix artwork" (Fix details → Artwork) and "Keep this one".
export function BackdropQueue({ bands, toFix, onlineEnabled }: BackdropQueueProps) {
  const t = useTranslations("Backdrops")
  const tErr = useTranslations("Errors")
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<{ text: string; kind: "done" | "error" } | null>(null)
  const [fixing, setFixing] = useState<BackdropConcert | null>(null)

  if (bands.length === 0) {
    return <EmptyState icon={CircleCheck} title={t("noneTitle")} description={t("noneDescription")} action={{ label: t("back"), href: "/settings/stats" }} bordered />
  }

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

  const fixButton = (concert: BackdropConcert, variant: "secondary" | "ghost") => (
    <Button icon={Wrench} label={t("fix")} ariaLabel={t("fixFor", { concert: concert.label })} size="sm" variant={variant} disabled={pending} onClick={() => setFixing(concert)} />
  )

  const card = (item: BackdropItem) => {
    const single = item.concerts.length === 1 ? item.concerts[0] : null
    return (
      <li key={item.key}>
        <article className={styles.queue__card}>
          <div className={styles.queue__media}>
            {item.artwork ? (
              <img src={`/art/${item.artwork.id}/sm?v=${item.artwork.version}`} alt="" className={styles.queue__img} loading="lazy" />
            ) : (
              <div className={styles.queue__empty}>
                <ImageOff aria-hidden="true" />
              </div>
            )}
            <GradeBadge
              grade={item.grade}
              text={item.artwork ? t("size", { width: item.artwork.width, height: item.artwork.height }) : t("gradeShort.none")}
              label={t(`grade.${item.grade}`)}
              className={styles.queue__grade}
            />
          </div>
          <div className={styles.queue__body}>
            <p className={styles.queue__owner}>{item.owner === "band" ? t("owner.band", { count: item.concerts.length }) : t(`owner.${item.owner ?? "none"}`)}</p>
            <ul className={styles.queue__reasons}>
              {item.reasons.map((r) => (
                <li key={r}>{t(`reason.${r}`)}</li>
              ))}
            </ul>
            {single ? (
              <Link href={single.href} className={styles.queue__concert}>
                {single.label}
              </Link>
            ) : (
              <details className={styles.queue__more}>
                <summary className={styles.queue__toggle}>{t("concerts", { count: item.concerts.length })}</summary>
                <ul className={styles.queue__concerts}>
                  {item.concerts.map((c) => (
                    <li key={c.id} className={styles.queue__row}>
                      <Link href={c.href} className={styles.queue__concert}>
                        {c.label}
                      </Link>
                      {fixButton(c, "ghost")}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
          {(single || item.artwork) && (
            <footer className={styles.queue__actions}>
              {single && fixButton(single, "secondary")}
              {item.artwork && (
                <Button
                  icon={Check}
                  label={t("keep")}
                  size="sm"
                  variant="ghost"
                  loading={busy === `keep:${item.key}`}
                  disabled={pending}
                  onClick={() => run(`keep:${item.key}`, () => keepBackdrop({ artworkId: item.artwork!.id, kept: true }), () => t("kept"))}
                />
              )}
            </footer>
          )}
        </article>
      </li>
    )
  }

  return (
    <div className={styles.queue}>
      <div className={styles.queue__bar}>
        <p className={styles.queue__summary}>{t("summary", { count: toFix, bands: bands.length })}</p>
        <p className={styles.queue__message} data-kind={message?.kind} aria-live="polite">
          {message?.text}
        </p>
      </div>

      {bands.map((band) => {
        const name = band.name || t("unknownBand")
        const headingId = `backdrops-${band.artistKey ?? "none"}`
        return (
          <section key={band.artistKey ?? ""} className={styles.queue__band} aria-labelledby={headingId}>
            <header className={styles.queue__head}>
              <Heading as="h2" size="h3" id={headingId} className={styles.queue__title}>
                {band.slug ? (
                  <Link href={`/artists/${band.slug}`} className={styles.queue__link} aria-label={t("openBand", { name })}>
                    {name}
                  </Link>
                ) : (
                  name
                )}
              </Heading>
              <div className={styles.queue__tools}>
                {band.bandBackdrop && band.artistKey && band.retarget.length > 0 && (
                  <>
                    <img src={`/art/${band.bandBackdrop.id}/sm?v=${band.bandBackdrop.version}`} alt={t("bandBackdrop")} className={styles.queue__thumb} loading="lazy" />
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
                {band.artistKey && <BandArtworkModal artistKey={band.artistKey} name={name} triggerVariant="secondary" />}
              </div>
            </header>
            <ul className={styles.queue__grid}>{band.items.map(card)}</ul>
          </section>
        )
      })}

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
    </div>
  )
}
