import { Check, Play } from "lucide-react"
import Link from "next/link"
import { useTranslations } from "next-intl"
import type { EpisodeView } from "@/lib/shows/view"
import { concertHref } from "@/lib/slug"
import styles from "./ShowEpisodes.module.scss"

type ShowEpisodesProps = {
  episodes: EpisodeView[]
  /** The episode Play starts, marked in the list. */
  nextId: string | null
  /** More than one season: a heading per season. */
  bySeason: boolean
}

/** "44m" / "1h 05m". */
function length(seconds: number | null, t: ReturnType<typeof useTranslations>): string | null {
  if (!seconds) return null
  const minutes = Math.round(seconds / 60)
  const hours = Math.floor(minutes / 60)
  return hours > 0 ? t("lengthHours", { hours, minutes: minutes % 60 }) : t("lengthMinutes", { minutes })
}

// A TV show's episodes (spec 013 US1), streaming style: a wide frame with how far it was watched, the
// number and name, its length, and what it's about. The whole row opens the episode.
export function ShowEpisodes({ episodes, nextId, bySeason }: ShowEpisodesProps) {
  const t = useTranslations("Documentaries")
  const tPlaylists = useTranslations("Playlists")
  const seasons = [...new Set(episodes.map((e) => e.season))]
  const list = (items: EpisodeView[]) => (
    <ol className={styles.episodes}>
      {items.map((e) => {
        const name = e.name ?? t("episodeNumber", { episode: e.episode })
        const time = length(e.seconds, tPlaylists)
        return (
          <li key={e.concertId} className={styles.episodes__item}>
            <Link href={concertHref(e.concert)} className={styles.episodes__row} data-next={e.concertId === nextId || undefined}>
              <span className={styles.episodes__still}>
                {(e.still ?? e.poster) && <img src={`/art/${(e.still ?? e.poster)!.id}/sm?v=${(e.still ?? e.poster)!.version}`} alt="" loading="lazy" decoding="async" />}
                <span className={styles.episodes__play} aria-hidden="true">
                  <Play />
                </span>
                {e.watched && (
                  <span className={styles.episodes__watched}>
                    <Check aria-hidden="true" />
                    <span className={styles.episodes__hidden}>{t("watched")}</span>
                  </span>
                )}
                {e.progress !== null && <progress className={styles.episodes__progress} value={e.progress} max={1} aria-label={t("progress", { percent: Math.round(e.progress * 100) })} />}
              </span>
              <span className={styles.episodes__text}>
                <span className={styles.episodes__head}>
                  <span className={styles.episodes__number}>{e.episode}</span>
                  <span className={styles.episodes__title}>{name}</span>
                  {time && <span className={styles.episodes__length}>{time}</span>}
                </span>
                {e.plot && <span className={styles.episodes__plot}>{e.plot}</span>}
              </span>
            </Link>
          </li>
        )
      })}
    </ol>
  )
  return (
    <div className={styles.seasons}>
      {seasons.map((s) => (
        <section key={s} className={styles.seasons__season} aria-labelledby={`season-${s}`}>
          <h2 id={`season-${s}`} className={styles.seasons__title}>
            {bySeason ? t("season", { season: s }) : t("episodesTitle")}
          </h2>
          {list(episodes.filter((e) => e.season === s))}
        </section>
      ))}
    </div>
  )
}
