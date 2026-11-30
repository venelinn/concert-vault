"use client"

import Link from "next/link"
import { useFormatter, useTranslations } from "next-intl"
import { useId } from "react"
import { GeneratedPoster } from "@/components/ui/GeneratedPoster"
import type { PosterArtwork } from "@/components/ui/Poster"
import type { CatalogItem } from "@/lib/db/queries"
import { formatConcertDate } from "@/lib/format-date"
import { splitArticle } from "@/lib/search/normalize"
import { concertHref, slugify, stripArtistPrefix } from "@/lib/slug"
import { resolutionTone } from "@/lib/resolution-tone"
import styles from "./ConcertTable.module.scss"

type ConcertTableProps = {
  items: CatalogItem[]
  posters: Record<string, PosterArtwork>
  offlineSourceIds: string[]
  backQuery?: string
  duplicateCounts?: Record<string, number>
}

// Catalog list view (FR-040, guide `responsive-table`): a real table with row headers, scrollable
// by keyboard; below 720 px of its own width each row becomes a card with inline labels.
export function ConcertTable({ items, posters, offlineSourceIds, backQuery, duplicateCounts }: ConcertTableProps) {
  const t = useTranslations("ConcertTable")
  const tCommon = useTranslations("Common")
  const tPoster = useTranslations("Poster")
  const tBands = useTranslations("Bands")
  const tQuality = useTranslations("Quality")
  const format = useFormatter()
  const captionId = useId()
  const offline = new Set(offlineSourceIds)

  const duration = (s: number | null) => {
    if (!s) return null
    const h = Math.floor(s / 3600)
    const m = Math.round((s % 3600) / 60)
    return h > 0 ? t("hours", { hours: h, minutes: String(m).padStart(2, "0") }) : t("minutes", { minutes: m })
  }

  return (
    <div className={styles.wrapper} role="region" aria-labelledby={captionId} tabIndex={0}>
      <table className={styles.table}>
        <caption id={captionId} className={styles.table__caption}>
          {t("caption", { count: items.length })}
        </caption>
        <thead>
          <tr>
            <th scope="col">{t("artist")}</th>
            <th scope="col">{t("date")}</th>
            <th scope="col">{t("show")}</th>
            <th scope="col">{t("city")}</th>
            <th scope="col">{t("format")}</th>
            <th scope="col">{t("source")}</th>
            <th scope="col">{t("duration")}</th>
            <th scope="col">{t("status")}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const artist = item.artist ?? tCommon("unknownArtist")
            const { article, rest } = splitArticle(artist)
            const group = item.groupCount && item.groupCount > 1 && item.artist ? item.groupCount : 0
            const href = group
              ? `/artists/${slugify(item.artist ?? "")}`
              : concertHref({ id: item.id, artist: item.artist, title: item.title, venue: item.venue, date: item.date }, backQuery || undefined)
            const art = posters[item.id]
            const show = group ? tBands("concerts", { count: group }) : (stripArtistPrefix(item.title, item.artist) ?? item.venue)
            const badges = [
              item.quality?.resolution ? { text: tQuality(`resolution.${item.quality.resolution}`), tone: resolutionTone(item.quality.resolution) } : null,
              item.status === "missing" ? { text: tPoster("missing") } : null,
              offline.has(item.sourceId) ? { text: tPoster("offline") } : null,
              !group && duplicateCounts?.[item.id] ? { text: tPoster("copies", { count: duplicateCounts[item.id] }) } : null,
            ].filter((b): b is { text: string; tone?: ReturnType<typeof resolutionTone> } => Boolean(b))
            return (
              <tr key={item.id}>
                <th scope="row" className={styles.table__artist}>
                  <Link href={href} className={styles.table__link}>
                    <span className={styles.table__thumb} aria-hidden="true">
                      {art ? (
                        <>
                          <img src={art.placeholder} alt="" className={styles.table__thumbImage} />
                          <img src={`/art/${art.id}/sm?v=${art.version}`} alt="" width={48} height={72} loading="lazy" decoding="async" className={styles.table__thumbImage} />
                        </>
                      ) : (
                        <GeneratedPoster artist={artist} paletteKey={item.artistKey} />
                      )}
                    </span>
                    <span className={styles.table__name}>
                      {article && <span className={styles.table__article}>{article} </span>}
                      {rest}
                    </span>
                  </Link>
                </th>
                <td data-label={t("date")}>{group ? null : (formatConcertDate(format, item.date, "short") ?? tCommon("unknownDate"))}</td>
                <td data-label={t("show")}>{show}</td>
                <td data-label={t("city")}>{group ? null : item.city}</td>
                <td data-label={t("format")}>{group ? null : `${item.format} · ${t(`media.${item.mediaType}`)}`}</td>
                <td data-label={t("source")}>{group ? null : item.sourceName}</td>
                <td data-label={t("duration")} className={styles.table__number}>{group ? null : duration(item.durationSeconds)}</td>
                <td data-label={t("status")}>
                  {badges.length > 0 && (
                    <span className={styles.table__badges}>
                      {badges.map((b) => (
                        <span key={b.text} className={styles.table__badge} data-resolution={b.tone}>
                          {b.text}
                        </span>
                      ))}
                    </span>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
