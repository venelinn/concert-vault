"use client"

import { ArrowDown, ArrowUp, ListMusic, X } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useFormatter, useTranslations } from "next-intl"
import { useState, useTransition } from "react"
import { movePlaylistItem, removePlaylistItem } from "@/actions/playlists"
import { Button } from "@/components/ui/Button"
import { EmptyState } from "@/components/ui/EmptyState"
import { formatConcertDate } from "@/lib/format-date"
import type { PlaylistEntryView } from "@/lib/playlists/view"
import { formatClock } from "@/lib/setlist"
import { concertHref, stripArtistPrefix } from "@/lib/slug"
import { isVarious } from "@/lib/various"
import styles from "./PlaylistEntries.module.scss"

type PlaylistEntriesProps = {
  playlistId: string
  entries: PlaylistEntryView[]
  /** Most played songs: read-only. */
  auto: boolean
}

// A playlist's entries in order (spec 011 US4): poster, song or concert, where it's from, length; for
// the owner's playlists Move up / Move down / Remove on each row.
export function PlaylistEntries({ playlistId, entries, auto }: PlaylistEntriesProps) {
  const t = useTranslations("Playlists")
  const tErr = useTranslations("Errors")
  const router = useRouter()
  const format = useFormatter()
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const run = (action: () => Promise<{ ok: boolean; error?: string }>) =>
    startTransition(async () => {
      const result = await action()
      if (!result.ok) setError(tErr(result.error ?? "saveFailed"))
      else setError(null)
      router.refresh()
    })

  if (entries.length === 0) return <EmptyState icon={ListMusic} title={t("emptyTitle")} description={t("emptyDescription")} bordered />

  return (
    <>
      {error && (
        <p className={styles.entries__error} role="status">
          {error}
        </p>
      )}
      <ol className={styles.entries}>
        {entries.map((e, i) => {
          const show = stripArtistPrefix(e.concert.title, e.concert.artist) ?? e.concert.venue
          const from = [e.concert.artist, show, formatConcertDate(format, e.concert.date, "short")].filter(Boolean).join(" · ")
          // "Various Artists" says little: a whole concert is named by its show alone.
          const title = e.songTitle ?? (isVarious(e.concert.artist) && show ? show : [e.concert.artist, show].filter(Boolean).join(" – "))
          return (
            <li key={`${i}-${e.item.concertId}-${e.item.songKey ?? ""}`} className={styles.entries__row} data-missing={e.missing || undefined}>
              <span className={styles.entries__number} aria-hidden="true">
                {i + 1}
              </span>
              <span className={styles.entries__thumb} aria-hidden="true">
                {e.poster && <img src={`/art/${e.poster.id}/sm?v=${e.poster.version}`} alt="" loading="lazy" decoding="async" />}
              </span>
              <span className={styles.entries__text}>
                <Link href={concertHref(e.concert)} className={styles.entries__title}>
                  {title}
                </Link>
                <span className={styles.entries__from}>
                  {e.missing ? t("songMissing") : e.songTitle ? from : [t("wholeConcert"), formatConcertDate(format, e.concert.date, "short")].filter(Boolean).join(" · ")}
                </span>
              </span>
              <span className={styles.entries__length}>{e.seconds ? formatClock(e.seconds) : null}</span>
              {!auto && (
                <span className={styles.entries__actions}>
                  <Button icon={ArrowUp} ariaLabel={t("moveUp", { title })} variant="ghost" size="sm" isRounded disabled={pending || i === 0} onClick={() => run(() => movePlaylistItem({ id: playlistId, from: i, to: i - 1 }))} />
                  <Button icon={ArrowDown} ariaLabel={t("moveDown", { title })} variant="ghost" size="sm" isRounded disabled={pending || i === entries.length - 1} onClick={() => run(() => movePlaylistItem({ id: playlistId, from: i, to: i + 1 }))} />
                  <Button icon={X} ariaLabel={t("remove", { title })} variant="ghost" size="sm" isRounded disabled={pending} onClick={() => run(() => removePlaylistItem({ id: playlistId, item: e.item }))} />
                </span>
              )}
            </li>
          )
        })}
      </ol>
    </>
  )
}
