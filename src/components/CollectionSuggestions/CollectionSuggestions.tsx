"use client"

import { Check, Search, X } from "lucide-react"
import Link from "next/link"
import { useFormatter, useTranslations } from "next-intl"
import { useState, useTransition } from "react"
import { answerDocumentary, answerSeries, lookUpTmdbDetails } from "@/actions/collections"
import { SettingsRow } from "@/components/SettingsGroup"
import { Button } from "@/components/ui/Button"
import type { SeriesReason } from "@/lib/collections/build"
import { formatConcertDate } from "@/lib/format-date"
import { concertHref, stripArtistPrefix } from "@/lib/slug"
import styles from "./CollectionSuggestions.module.scss"

export type SuggestedConcert = { id: string; artist: string | null; title: string | null; venue: string | null; date: string | null }

export type SeriesItem = { concert: SuggestedConcert; series: string; seriesName: string; reasons: SeriesReason[] }

type CollectionSuggestionsProps = {
  series: SeriesItem[]
  documentaries: SuggestedConcert[]
  /** Matched films whose TMDb details haven't been looked up. */
  missing: number
}

// Settings → Collections (spec 012 US1): series and Documentary suggestions from names and TMDb
// details, each answered once with Yes or No; and the button that looks the TMDb details up.
export function CollectionSuggestions({ series, documentaries, missing }: CollectionSuggestionsProps) {
  const t = useTranslations("Collections")
  const tErr = useTranslations("Errors")
  const tCommon = useTranslations("Common")
  const format = useFormatter()
  const [pending, startTransition] = useTransition()
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const name = (c: SuggestedConcert) => {
    const artist = c.artist ?? tCommon("unknownArtist")
    const show = [stripArtistPrefix(c.title, c.artist) ?? c.venue, formatConcertDate(format, c.date, "short")].filter(Boolean).join(" · ")
    return { artist, show, label: [artist, show].filter(Boolean).join(", ") }
  }
  const reason = (r: SeriesReason) => (r.kind === "name" ? t("reason.name", { phrase: r.phrase }) : r.kind === "keyword" ? t("reason.keyword", { value: r.value }) : t("reason.studio", { value: r.value }))

  const run = (key: string, task: () => Promise<{ ok: boolean; error?: string } & object>) => {
    setBusy(key)
    setMessage(null)
    startTransition(async () => {
      const result = await task()
      if (!result.ok && "error" in result && result.error) setMessage(tErr(result.error))
      setBusy(null)
    })
  }

  const lookUp = () =>
    run("lookup", async () => {
      const result = await lookUpTmdbDetails()
      if (result.ok) setMessage(t("lookedUp", { done: result.done, left: result.left, failed: result.failed }))
      return result
    })

  const row = (key: string, c: SuggestedConcert, what: string, note: string, answer: (yes: boolean) => Promise<{ ok: boolean }>) => {
    const n = name(c)
    return (
      <li key={key} className={styles.suggestions__item}>
        <div className={styles.suggestions__body}>
          <Link href={concertHref(c)} className={styles.suggestions__link}>
            <span className={styles.suggestions__artist}>{n.artist}</span>
            <span className={styles.suggestions__show}>{n.show}</span>
          </Link>
          <p className={styles.suggestions__note}>
            <span className={styles.suggestions__what}>{what}</span>
            <span>{note}</span>
          </p>
        </div>
        <div className={styles.suggestions__actions}>
          <Button icon={Check} label={t("yes")} ariaLabel={t("yesFor", { what, name: n.label })} variant="secondary" size="sm" loading={pending && busy === `${key}:yes`} onClick={() => run(`${key}:yes`, () => answer(true))} />
          <Button icon={X} label={t("no")} ariaLabel={t("noFor", { what, name: n.label })} variant="ghost" size="sm" loading={pending && busy === `${key}:no`} onClick={() => run(`${key}:no`, () => answer(false))} />
        </div>
      </li>
    )
  }

  return (
    <>
      <SettingsRow
        label={t("lookUpLabel")}
        description={missing > 0 ? t("lookUpMissing", { count: missing }) : t("lookUpDone")}
        control={<Button icon={Search} label={t("lookUp")} variant="secondary" size="sm" disabled={missing === 0} loading={pending && busy === "lookup"} onClick={lookUp} />}
      >
        {message && (
          <p className={styles.suggestions__message} role="status">
            {message}
          </p>
        )}
      </SettingsRow>
      <SettingsRow label={t("seriesLabel")} description={series.length > 0 ? t("seriesCount", { count: series.length }) : t("seriesNone")}>
        {series.length > 0 && (
          <ul className={styles.suggestions}>
            {series.map((s) => row(`${s.concert.id}|${s.series}`, s.concert, s.seriesName, s.reasons.map(reason).join(" · "), (yes) => answerSeries({ concertId: s.concert.id, series: s.series, yes })))}
          </ul>
        )}
      </SettingsRow>
      <SettingsRow label={t("documentaryLabel")} description={documentaries.length > 0 ? t("documentaryCount", { count: documentaries.length }) : t("documentaryNone")}>
        {documentaries.length > 0 && (
          <ul className={styles.suggestions}>
            {documentaries.map((c) => row(`${c.id}|documentary`, c, t("documentaryWhat"), t("reason.genre"), (yes) => answerDocumentary({ concertId: c.id, yes })))}
          </ul>
        )}
      </SettingsRow>
    </>
  )
}
