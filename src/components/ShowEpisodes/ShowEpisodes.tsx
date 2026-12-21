import { Check } from "lucide-react"
import Link from "next/link"
import { useTranslations } from "next-intl"
import type { EpisodeView } from "@/lib/shows/view"
import { formatClock } from "@/lib/setlist"
import { concertHref } from "@/lib/slug"
import styles from "./ShowEpisodes.module.scss"

type ShowEpisodesProps = {
  episodes: EpisodeView[]
  /** The episode Play starts, marked in the list. */
  nextId: string | null
  /** More than one season: a heading per season. */
  bySeason: boolean
}

// A TV show's episodes in order (spec 013 US1): number, poster, name, length, and whether it was
// watched or how far it got.
export function ShowEpisodes({ episodes, nextId, bySeason }: ShowEpisodesProps) {
  const t = useTranslations("Documentaries")
  const seasons = [...new Set(episodes.map((e) => e.season))]
  const list = (items: EpisodeView[]) => (
    <ol className={styles.episodes}>
      {items.map((e) => {
        const name = e.name ?? t("episodeNumber", { episode: e.episode })
        return (
          <li key={e.concertId} className={styles.episodes__row} data-next={e.concertId === nextId || undefined}>
            <span className={styles.episodes__number}>{t("episodeCode", { season: e.season, episode: e.episode })}</span>
            <span className={styles.episodes__thumb} aria-hidden="true">
              {e.poster && <img src={`/art/${e.poster.id}/sm?v=${e.poster.version}`} alt="" loading="lazy" decoding="async" />}
            </span>
            <span className={styles.episodes__text}>
              <Link href={concertHref(e.concert)} className={styles.episodes__title}>
                {name}
              </Link>
              {e.progress !== null && (
                <progress className={styles.episodes__progress} value={e.progress} max={1} aria-label={t("progress", { percent: Math.round(e.progress * 100) })} />
              )}
            </span>
            <span className={styles.episodes__state}>
              {e.watched && (
                <span className={styles.episodes__watched}>
                  <Check className={styles.episodes__icon} aria-hidden="true" />
                  {t("watched")}
                </span>
              )}
            </span>
            <span className={styles.episodes__length}>{e.seconds ? formatClock(e.seconds) : null}</span>
          </li>
        )
      })}
    </ol>
  )
  if (!bySeason) return list(episodes)
  return (
    <div className={styles.seasons}>
      {seasons.map((s) => (
        <section key={s} className={styles.seasons__season} aria-labelledby={`season-${s}`}>
          <h2 id={`season-${s}`} className={styles.seasons__title}>
            {t("season", { season: s })}
          </h2>
          {list(episodes.filter((e) => e.season === s))}
        </section>
      ))}
    </div>
  )
}
