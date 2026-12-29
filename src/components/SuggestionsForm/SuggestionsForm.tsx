"use client"

import { ArrowRight, ArrowUpRight, Building2, CalendarDays, CircleCheck, Clapperboard, Landmark, MapPin, Sparkles, Users, UsersRound, Video, type LucideIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useFormatter, useTranslations } from "next-intl"
import { useState, useTransition } from "react"
import { applySuggestions } from "@/actions/concerts"
import { Button } from "@/components/ui/Button"
import { EmptyState } from "@/components/ui/EmptyState"
import { GeneratedPoster } from "@/components/ui/GeneratedPoster"
import { Heading } from "@/components/ui/Heading"
import type { PosterArtwork } from "@/components/ui/Poster"
import { formatConcertDate } from "@/lib/format-date"
import type { ConcertSuggestions } from "@/lib/fix/suggestions"
import type { Suggestion } from "@/lib/fix/suggest"
import { stripArtistPrefix } from "@/lib/slug"
import { isVarious } from "@/lib/various"
import styles from "./SuggestionsForm.module.scss"

type SuggestionsFormProps = {
  concerts: (ConcertSuggestions & { href: string; artistKey: string | null })[]
  posters: Record<string, PosterArtwork>
}

type Group = "event" | "band" | "film" | "clip" | "date" | "place" | "city"
const GROUPS: { key: Group; icon: LucideIcon }[] = [
  { key: "event", icon: UsersRound },
  { key: "band", icon: Users },
  { key: "film", icon: Clapperboard },
  { key: "clip", icon: Video },
  { key: "date", icon: CalendarDays },
  { key: "place", icon: MapPin },
  { key: "city", icon: Building2 },
]

const groupOf = (s: Suggestion): Group =>
  s.field === "artist" ? (isVarious(s.value) ? "event" : "band") : s.field === "type" ? (s.value === "clip" ? "clip" : "film") : s.field === "date" ? "date" : s.field === "city" ? "city" : "place"

const keyOf = (id: string, s: Suggestion) => `${id}:${s.field}`

type Row = { concert: SuggestionsFormProps["concerts"][number]; s: Suggestion; key: string }

// The review page: suggestions grouped by what they change (band, type, date, place), each row
// showing the concert, "now → suggested" and the words it was found in. Everything starts ticked;
// untick the wrong ones (one by one or a whole group), then save the rest at once.
export function SuggestionsForm({ concerts, posters }: SuggestionsFormProps) {
  const t = useTranslations("Suggest")
  const format = useFormatter()
  const router = useRouter()
  const [off, setOff] = useState<Set<string>>(new Set())
  const [pending, startTransition] = useTransition()
  const [result, setResult] = useState<{ ok: boolean; count: number } | null>(null)

  const rows: Row[] = concerts.flatMap((concert) => concert.suggestions.map((s) => ({ concert, s, key: keyOf(concert.id, s) })))
  const chosen = rows.filter((r) => !off.has(r.key))

  if (rows.length === 0) {
    return <EmptyState icon={CircleCheck} title={t("noneTitle")} description={t("noneDescription")} action={{ label: t("back"), href: "/settings/stats" }} bordered />
  }

  const setMany = (keys: string[], on: boolean) =>
    setOff((prev) => {
      const next = new Set(prev)
      for (const k of keys) {
        if (on) next.delete(k)
        else next.add(k)
      }
      return next
    })

  const save = () =>
    startTransition(async () => {
      const res = await applySuggestions(chosen.map(({ concert, s }) => ({ id: concert.id, field: s.field, value: s.value })))
      setResult({ ok: res.ok, count: chosen.length })
      if (res.ok) {
        setOff(new Set())
        router.refresh()
      }
    })

  /** How a value reads: dates in words, Various Artists and the type spelled out, empty as "Not set". */
  const show = (field: Suggestion["field"], value: string | null) => {
    if (field === "type") return value === "film" ? t("film") : value === "clip" ? t("clip") : t("concert")
    if (!value) return t("notSet")
    if (field === "date") return formatConcertDate(format, value, "long") ?? value
    if (field === "artist" && isVarious(value)) return t("various")
    return value
  }
  const current = (r: Row) => {
    const c = r.concert
    return r.s.field === "artist" ? c.artist : r.s.field === "date" ? c.date : r.s.field === "venue" ? c.venue : r.s.field === "city" ? c.city : null
  }

  return (
    <div className={styles.suggest}>
      <div className={styles.suggest__bar}>
        <p className={styles.suggest__summary}>{t("summary", { count: rows.length, concerts: concerts.length })}</p>
        <Button icon={Sparkles} label={t("apply", { count: chosen.length })} variant="primary" isRounded loading={pending} disabled={chosen.length === 0} onClick={save} />
      </div>
      {result && (
        <p className={styles.suggest__result} role="status">
          {result.ok ? t("applied", { count: result.count }) : t("failed")}
        </p>
      )}

      {GROUPS.map(({ key: group, icon: Icon }) => {
        // Cities from a well-known venue or festival first: they are the surest.
        const list = rows.filter((r) => groupOf(r.s) === group).sort((a, b) => Number(Boolean(b.s.known)) - Number(Boolean(a.s.known)))
        if (list.length === 0) return null
        const known = list.filter((r) => r.s.known)
        const keys = list.map((r) => r.key)
        const selected = list.filter((r) => !off.has(r.key)).length
        const headingId = `suggest-${group}`
        return (
          <section key={group} className={styles.suggest__group} aria-labelledby={headingId}>
            <header className={styles.suggest__head}>
              <span className={styles.suggest__icon} aria-hidden="true">
                <Icon />
              </span>
              <div className={styles.suggest__heading}>
                <Heading as="h2" size="h4" id={headingId} className={styles.suggest__title}>
                  {t(`groups.${group}.title`)}
                </Heading>
                <p className={styles.suggest__count}>{t("selected", { selected, count: list.length })}</p>
                <p className={styles.suggest__description}>{t(`groups.${group}.description`)}</p>
              </div>
              <div className={styles.suggest__actions}>
                {known.length > 0 && known.length < list.length && (
                  <Button
                    icon={Landmark}
                    label={t("onlyKnown", { count: known.length })}
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setMany(keys, false)
                      setMany(known.map((r) => r.key), true)
                    }}
                  />
                )}
                <Button
                  label={selected === list.length ? t("selectNone") : t("selectAll")}
                  size="sm"
                  variant="ghost"
                  onClick={() => setMany(keys, selected !== list.length)}
                />
              </div>
            </header>

            <ul className={styles.suggest__rows}>
              {list.map((r) => {
                const c = r.concert
                const art = posters[c.id]
                const showName = stripArtistPrefix(c.title, c.artist) ?? c.venue
                const fieldLabel = t(`field.${r.s.field}`)
                return (
                  <li key={r.key} className={styles.suggest__item}>
                    <label className={styles.suggest__row} data-off={off.has(r.key) || undefined}>
                      <input type="checkbox" className={styles.suggest__check} checked={!off.has(r.key)} onChange={(e) => setMany([r.key], e.target.checked)} />
                      <span className={styles.suggest__thumb} aria-hidden="true">
                        {art ? (
                          <img src={`/art/${art.id}/sm?v=${art.version}`} alt="" width={40} height={60} loading="lazy" decoding="async" className={styles["suggest__thumb-image"]} />
                        ) : (
                          <GeneratedPoster artist={c.artist ?? ""} paletteKey={c.artistKey} />
                        )}
                      </span>
                      <span className={styles.suggest__body}>
                        <span className={styles.suggest__concert}>
                          <span className={styles.suggest__artist}>{c.artist}</span>
                          {showName && <span className={styles.suggest__show}>{showName}</span>}
                        </span>
                        <span className={styles.suggest__change}>
                          {group === "place" && <span className={styles.suggest__field}>{fieldLabel}</span>}
                          <span className={styles.suggest__side}>
                            <span className={styles["suggest__side-label"]}>{t("before")}</span>
                            <span className={styles.suggest__from}>{show(r.s.field, current(r))}</span>
                          </span>
                          <ArrowRight className={styles.suggest__arrow} aria-hidden="true" />
                          <span className={styles.suggest__side}>
                            <span className={styles["suggest__side-label"]}>{t("after")}</span>
                            <span className={styles.suggest__to}>{show(r.s.field, r.s.value)}</span>
                          </span>
                        </span>
                        <span className={styles.suggest__evidence}>
                          {r.s.known ? t("knownPlace") : t(`source.${r.s.source}`)}: <q className={styles.suggest__quote}>{r.s.evidence}</q>
                        </span>
                      </span>
                    </label>
                    <Button icon={ArrowUpRight} ariaLabel={t("open", { name: [c.artist, showName].filter(Boolean).join(" – ") })} href={c.href} size="sm" variant="ghost" className={styles.suggest__open} />
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
