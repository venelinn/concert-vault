"use client"

import Link from "next/link"
import { useFormatter, useTranslations } from "next-intl"
import { useId, type ReactNode } from "react"
import { GeneratedPoster } from "@/components/ui/GeneratedPoster"
import type { PosterArtwork } from "@/components/ui/Poster"
import type { CatalogItem } from "@/lib/db/queries"
import { formatConcertDate } from "@/lib/format-date"
import { splitArticle } from "@/lib/search/normalize"
import { concertHref, slugify, stripArtistPrefix } from "@/lib/slug"
import { resolutionTone } from "@/lib/resolution-tone"
import { isVarious } from "@/lib/various"
import styles from "./ConcertTable.module.scss"

type ConcertTableProps<T extends CatalogItem> = {
  items: T[]
  posters: Record<string, PosterArtwork>
  offlineSourceIds: string[]
  backQuery?: string
  duplicateCounts?: Record<string, number>
  /** Band genre by artist key (shown as a pill). */
  genres?: Record<string, string>
  /** Row toggle by concert id (not on band rows): My list locally, My picks on the published copy.
   *  Rendered ahead of time, since a function can't be passed from a server page. */
  actions?: Record<string, ReactNode>
  /** Extra detail by concert id for the second line, e.g. the size on the published copy. */
  metas?: Record<string, string>
}

// Catalog list view (FR-040, guide `responsive-table`): a real table, styled as one framed list.
// Each row is a link as a whole (the title link stretches over it); the row toggle sits above it.
// Below 720 px of its own width each row becomes a compact card.
export function ConcertTable<T extends CatalogItem>({ items, posters, offlineSourceIds, backQuery, duplicateCounts, genres, actions, metas }: ConcertTableProps<T>) {
  const t = useTranslations("ConcertTable")
  const tCommon = useTranslations("Common")
  const tPoster = useTranslations("Poster")
  const tBands = useTranslations("Bands")
  const tQuality = useTranslations("Quality")
  const format = useFormatter()
  const captionId = useId()
  const offline = new Set(offlineSourceIds)
  // What the row is when it isn't a concert recording: its own column, shown only when the page has one.
  const kindOf = (item: T) => (item.groupCount && item.groupCount > 1 && item.artist ? null : item.film ? tPoster("film") : item.clip ? tPoster("clip") : null)
  const showKind = items.some((item) => kindOf(item))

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
            <th scope="col" className={styles.table__concert}>
              {t("concert")}
            </th>
            <th scope="col">{t("genre")}</th>
            {showKind && <th scope="col">{t("type")}</th>}
            <th scope="col">{t("date")}</th>
            <th scope="col">{t("format")}</th>
            <th scope="col" className={styles.table__end}>
              {t("length")}
            </th>
            {actions && (
              <th scope="col">
                <span className={styles.table__hidden}>{t("actions")}</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const artist = item.artist ?? tCommon("unknownArtist")
            const group = item.groupCount && item.groupCount > 1 && item.artist ? item.groupCount : 0
            const href = group
              ? `/artists/${slugify(item.artist ?? "")}`
              : concertHref({ id: item.id, artist: item.artist, title: item.title, venue: item.venue, date: item.date }, backQuery || undefined)
            const art = posters[item.id]
            const show = group ? null : (stripArtistPrefix(item.title, item.artist) ?? item.venue)
            // A single "Various Artists" row is named by its show, the artist going under it (as on the posters).
            const byShow = !group && isVarious(item.artist) && Boolean(show)
            const { article, rest } = byShow && show ? { article: null, rest: show } : splitArticle(artist)
            // Band rows: the count is in the Length column already.
            const detail = group ? null : [byShow ? artist : show, item.city, metas?.[item.id]].filter(Boolean).join(" · ")
            const kind = kindOf(item)
            const genre = item.artistKey ? genres?.[item.artistKey] : undefined
            // Can it play? Missing (red) / Offline sit beside the name; copies stay with the format.
            const missing = item.status === "missing"
            const isOffline = offline.has(item.sourceId)
            const flags = [
              !group && duplicateCounts?.[item.id] ? tPoster("copies", { count: duplicateCounts[item.id] }) : null,
            ].filter((f): f is string => Boolean(f))
            return (
              <tr key={item.id} className={styles.table__row}>
                <th scope="row" className={styles.table__concert}>
                  <span className={styles.table__main}>
                    <span className={styles.table__thumb} aria-hidden="true">
                      {art ? (
                        <>
                          <img src={art.placeholder} alt="" className={styles.table__thumbImage} />
                          <img src={`/art/${art.id}/sm?v=${art.version}`} alt="" width={44} height={66} loading="lazy" decoding="async" className={styles.table__thumbImage} />
                        </>
                      ) : (
                        <GeneratedPoster artist={artist} paletteKey={item.artistKey} />
                      )}
                    </span>
                    <span className={styles.table__text}>
                      <span className={styles.table__title}>
                        <Link href={href} className={styles.table__link}>
                          {article && <span className={styles.table__article}>{article} </span>}
                          {rest}
                        </Link>
                        {missing && (
                          <span className={styles.table__flag} data-tone="error">
                            {tPoster("missing")}
                          </span>
                        )}
                        {isOffline && <span className={styles.table__flag}>{tPoster("offline")}</span>}
                      </span>
                      {detail && <span className={styles.table__detail}>{detail}</span>}
                    </span>
                  </span>
                </th>
                <td>{genre && <span className={styles.table__genre}>{genre}</span>}</td>
                {showKind && <td>{kind && <span className={styles.table__flag}>{kind}</span>}</td>}
                <td className={styles.table__muted}>{group ? null : (formatConcertDate(format, item.date, "short") ?? tCommon("unknownDate"))}</td>
                <td>
                  <span className={styles.table__badges}>
                    {item.quality?.resolution && (
                      <span className={styles.table__badge} data-resolution={resolutionTone(item.quality.resolution)}>
                        {tQuality(`resolution.${item.quality.resolution}`)}
                      </span>
                    )}
                    {flags.map((f) => (
                      <span key={f} className={styles.table__flag}>
                        {f}
                      </span>
                    ))}
                  </span>
                </td>
                <td className={styles.table__end}>{group ? tBands("concerts", { count: group }) : duration(item.durationSeconds)}</td>
                {actions && <td className={styles.table__action}>{group ? null : actions[item.id]}</td>}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
