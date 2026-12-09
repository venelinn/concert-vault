import { ListMusic } from "lucide-react"
import Link from "next/link"
import { useFormatter, useTranslations } from "next-intl"
import { Button } from "@/components/ui/Button"
import type { QueueItem } from "@/lib/chapters/queue"
import { formatConcertDate } from "@/lib/format-date"
import { formatClock } from "@/lib/setlist"
import { concertHref, concertSlug, stripArtistPrefix } from "@/lib/slug"
import styles from "./ChaptersQueue.module.scss"

type ChaptersQueueProps = { items: QueueItem[]; total: number }

// Concert videos without a song list. The name opens the concert; only "Fix chapters" starts the
// work, because drafting keeps this Mac busy for minutes.
export function ChaptersQueue({ items, total }: ChaptersQueueProps) {
  const t = useTranslations("Chapters")
  const tCommon = useTranslations("Common")
  const format = useFormatter()
  return (
    <div className={styles.queue}>
      <ul className={styles.queue__list}>
        {items.map((item) => {
          const artist = item.artist ?? tCommon("unknownArtist")
          const show = [stripArtistPrefix(item.title, item.artist) ?? item.venue, formatConcertDate(format, item.date, "short")].filter(Boolean).join(" · ")
          return (
            <li key={item.id} className={styles.queue__item}>
              <Button
                icon={ListMusic}
                label={t("queue.draft")}
                ariaLabel={t("queue.draftFor", { name: [artist, show].filter(Boolean).join(", ") })}
                variant="accent"
                isRounded
                href={`/settings/chapters/${concertSlug(item)}?start=1&from=list`}
              />
              <Link href={concertHref(item)} className={styles.queue__link}>
                <span className={styles.queue__artist}>{artist}</span>
                <span className={styles.queue__show}>{show}</span>
              </Link>
              {item.durationSeconds !== null && <span className={styles.queue__time}>{formatClock(item.durationSeconds)}</span>}
            </li>
          )
        })}
      </ul>
      {total > items.length && <p className={styles.queue__more}>{t("queue.more", { count: total - items.length })}</p>}
    </div>
  )
}
