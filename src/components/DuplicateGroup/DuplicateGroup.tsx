"use client"

import { Check, EyeOff, RotateCcw } from "lucide-react"
import { useRouter } from "next/navigation"
import { useFormatter, useTranslations } from "next-intl"
import { useId, useTransition } from "react"
import { choosePreferred, markNotDuplicates, restoreGroup } from "@/actions/duplicates"
import { Button } from "@/components/ui/Button"
import { Heading } from "@/components/ui/Heading"
import { Poster, type PosterArtwork } from "@/components/ui/Poster"
import type { DuplicateGroup as Group } from "@/lib/duplicates/queries"
import { formatConcertDate } from "@/lib/format-date"
import { concertHref, stripArtistPrefix } from "@/lib/slug"
import styles from "./DuplicateGroup.module.scss"

type DuplicateGroupProps = { group: Group; posters: Record<string, PosterArtwork>; editable: boolean }

// One duplicate group (contracts/ui-screens.md "Duplicates"): copies side by side, preferred, dismiss.
export function DuplicateGroup({ group, posters, editable }: DuplicateGroupProps) {
  const t = useTranslations("Duplicates")
  const tCommon = useTranslations("Common")
  const format = useFormatter()
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const headingId = useId()
  const act = (fn: () => Promise<unknown>) =>
    startTransition(async () => {
      await fn()
      router.refresh()
    })
  const artist = group.artist ?? tCommon("unknownArtist")

  return (
    <article className={styles.group} aria-labelledby={headingId}>
      <header className={styles.group__header}>
        <Heading as="h2" size="h4" id={headingId}>
          {artist} · {formatConcertDate(format, group.date)}
        </Heading>
        {editable &&
          (group.dismissed ? (
            <Button icon={RotateCcw} label={t("restore")} size="sm" variant="ghost" disabled={pending} onClick={() => act(() => restoreGroup(group.dupKey))} />
          ) : (
            <Button icon={EyeOff} label={t("notDuplicates")} size="sm" variant="ghost" disabled={pending} onClick={() => act(() => markNotDuplicates(group.dupKey))} />
          ))}
      </header>
      <ul className={styles.group__members}>
        {group.members.map((m) => {
          const show = stripArtistPrefix(m.title, m.artist) ?? m.venue
          return (
            <li key={m.id} className={styles.group__member} data-preferred={String(m.isPreferred)}>
              <Poster
                href={concertHref({ id: m.id, artist: m.artist, title: m.title, venue: m.venue, date: m.date })}
                label={[artist, show, m.sourceName].filter(Boolean).join(", ")}
                artwork={posters[m.id] ?? null}
                generated={{ artist, date: formatConcertDate(format, m.date, "short"), venue: show, paletteKey: m.artistKey }}
                badges={{ missing: m.status === "missing" }}
              />
              <dl className={styles.group__facts}>
                <dt>{t("source")}</dt>
                <dd>{m.sourceName}</dd>
                <dt>{t("format")}</dt>
                <dd>
                  {m.format} · {t(`media.${m.mediaType}`)}
                  {m.quality?.resolution ? ` · ${m.quality.resolution}` : ""}
                </dd>
                <dt>{t("size")}</dt>
                <dd>{format.number(m.totalBytes / 1e9, { style: "unit", unit: "gigabyte", maximumFractionDigits: 1 })}</dd>
                <dt>{t("location")}</dt>
                <dd className={styles.group__path}>{m.relPath}</dd>
              </dl>
              {editable ? (
                <Button
                  icon={m.isPreferred ? Check : undefined}
                  label={m.isPreferred ? t("preferred") : t("markPreferred")}
                  size="sm"
                  variant={m.isPreferred ? "primary" : "secondary"}
                  aria-pressed={m.isPreferred}
                  disabled={pending}
                  onClick={() => act(() => choosePreferred({ dupKey: group.dupKey, concertId: m.isPreferred ? null : m.id }))}
                />
              ) : (
                m.isPreferred && <span className={styles.group__badge}>{t("preferred")}</span>
              )}
            </li>
          )
        })}
      </ul>
    </article>
  )
}
