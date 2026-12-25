"use client"

import { ListMusic, X } from "lucide-react"
import Link from "next/link"
import { useFormatter, useTranslations } from "next-intl"
import { useState, useTransition } from "react"
import { dismissReview } from "@/actions/chapters"
import { Button } from "@/components/ui/Button"
import { Chip } from "@/components/ui/Chip"
import type { ReviewItem } from "@/lib/db/chapter-review"
import { formatConcertDate } from "@/lib/format-date"
import { formatClock } from "@/lib/setlist"
import { concertHref, concertSlug, stripArtistPrefix } from "@/lib/slug"
import styles from "./ChapterReviews.module.scss"

type ChapterReviewsProps = {
  items: ReviewItem[]
  /** Fixing needs the Concert Chapters app (pnpm dev); dismissing works everywhere. */
  canFix: boolean
}

// Concerts flagged on a TV (spec 010), newest first: why (wrong chapters, won't play, sound…), where the
// owner was, and what the TV saw while playing. Saving the chapters takes the "chapters" reason off;
// Dismiss takes the whole flag off by hand. Fix chapters only shows for a chapters flag.
export function ChapterReviews({ items, canFix }: ChapterReviewsProps) {
  const t = useTranslations("Chapters")
  const tCommon = useTranslations("Common")
  const format = useFormatter()
  const [pending, startTransition] = useTransition()
  const [busy, setBusy] = useState<string | null>(null)

  const dismiss = (id: string) => {
    setBusy(id)
    startTransition(async () => {
      await dismissReview(id)
      setBusy(null)
    })
  }

  return (
    <ul className={styles.reviews}>
      {items.map((item) => {
        const artist = item.artist ?? tCommon("unknownArtist")
        const show = [stripArtistPrefix(item.title, item.artist) ?? item.venue, formatConcertDate(format, item.date, "short")].filter(Boolean).join(" · ")
        const name = [artist, show].filter(Boolean).join(", ")
        const when = format.relativeTime(new Date(item.flaggedAt))
        const at = item.positionSeconds !== null ? formatClock(item.positionSeconds) : null
        const where = at && item.song ? t("review.atSong", { time: at, song: item.song }) : at ? t("review.at", { time: at }) : null
        return (
          <li key={item.id} className={styles.reviews__item}>
            {canFix && item.reasons.includes("chapters") && (
              <Button
                icon={ListMusic}
                label={t("queue.draft")}
                ariaLabel={t("queue.draftFor", { name })}
                variant="accent"
                isRounded
                href={`/settings/chapters/${concertSlug(item)}?start=1&from=list`}
              />
            )}
            <div className={styles.reviews__body}>
              <Link href={concertHref(item)} className={styles.reviews__link}>
                <span className={styles.reviews__artist}>{artist}</span>
                <span className={styles.reviews__show}>{show}</span>
              </Link>
              <p className={styles.reviews__reasons}>
                {item.reasons.map((r) => (
                  <Chip key={r} tone={r === "chapters" ? "default" : "warning"}>
                    {t(`review.reason.${r}`)}
                  </Chip>
                ))}
              </p>
              <p className={styles.reviews__note}>
                {where && <span className={styles.reviews__where}>{where}</span>}
                <span>{item.device ? t("review.flaggedOn", { device: item.device, when }) : t("review.flagged", { when })}</span>
              </p>
              {item.detail && <p className={styles.reviews__detail}>{t("review.detail", { detail: item.detail })}</p>}
            </div>
            <Button
              icon={X}
              ariaLabel={t("review.dismissFor", { name })}
              variant="ghost"
              size="sm"
              isRounded
              loading={pending && busy === item.id}
              onClick={() => dismiss(item.id)}
            />
          </li>
        )
      })}
    </ul>
  )
}
