import Link from "next/link"
import { useTranslations } from "next-intl"
import type { TvStatsView } from "@/lib/history/tv-stats"
import { STATS_PERIODS } from "@/lib/history/tv-stats"
import { Heading } from "@/components/ui/Heading"
import styles from "./WatchingOverview.module.scss"

type WatchingOverviewProps = {
  stats: TvStatsView
  /** Band page slugs by artist key, for the cards. */
  slugs: Record<string, string>
}

/** "4h45", "52 min". */
function span(seconds: number, minutesLabel: (n: number) => string): string {
  const minutes = Math.round(seconds / 60)
  return minutes >= 60 ? `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, "0")}` : minutesLabel(minutes)
}

/** The web's art route for a TV art URL ("art/<id>/sm?v=…"). */
const webArt = (url: string | null) => (url ? `/${url}` : null)

/** Brightness step of a grid square, 0 (nothing) to 5. */
const level = (v: number, max: number) => (v <= 0 ? 0 : Math.max(1, Math.ceil((v / max) * 5)))

// Your watching, as on the TV's stats screen (in the style of Cinaura's): hours in the last 7, 30 or
// 180 days, concerts against documentaries, when you watch, and the bands watched most.
export function WatchingOverview({ stats, slugs }: WatchingOverviewProps) {
  const t = useTranslations("WatchingOverview")
  const hours = stats.seconds / 3600
  const [value, unit] =
    hours >= 10 ? [String(Math.round(hours)), t("hours")] : hours >= 1 ? [hours.toFixed(1), t("hours")] : [String(Math.round(stats.seconds / 60)), t("minutes")]
  const max = Math.max(1, ...stats.heat.flat())
  const backdrop = webArt(stats.top[0]?.backdrop ?? null)
  const minutesLabel = (n: number) => t("minutesShort", { n })

  return (
    <section className={styles.overview} aria-labelledby="watching-overview-title">
      {backdrop && <img className={styles.overview__backdrop} src={backdrop} alt="" loading="lazy" decoding="async" />}
      <div className={styles.overview__head}>
        <Heading as="h2" size="h2" id="watching-overview-title">
          {t("title")}
        </Heading>
        <nav className={styles.overview__periods} aria-label={t("periods")}>
          {STATS_PERIODS.map((d) => (
            <Link key={d} href={`/settings/stats?days=${d}`} scroll={false} className={styles.overview__period} aria-current={d === stats.days ? "true" : undefined}>
              {t("lastDays", { days: d })}
            </Link>
          ))}
        </nav>
      </div>

      {stats.seconds <= 0 ? (
        <p className={styles.overview__none}>{t("none", { days: stats.days })}</p>
      ) : (
        <>
          <div className={styles.overview__top}>
            <div className={styles.overview__totals}>
              <p className={styles.overview__big}>
                <span className={styles.overview__value}>{value}</span> <span className={styles.overview__unit}>{unit}</span>
              </p>
              <div className={styles.overview__split}>
                <span>{t("concerts")}</span>
                <progress className={styles.overview__bar} max={Math.max(1, stats.seconds)} value={stats.concertSeconds} aria-label={t("splitLabel")} />
                <span>{t("documentaries")}</span>
              </div>
            </div>

            <div className={styles.overview__facts}>
              <dl className={styles.overview__list}>
                {stats.busiestDay !== null && (
                  <div className={styles.overview__fact}>
                    <dt>{t("busiestDay")}</dt>
                    <dd>{t(`days.${stats.busiestDay}`)}</dd>
                  </div>
                )}
                {stats.busiestHours && (
                  <div className={styles.overview__fact}>
                    <dt>{t("busiestTime")}</dt>
                    <dd>{t("timeRange", { from: stats.busiestHours[0], to: stats.busiestHours[1] })}</dd>
                  </div>
                )}
                <div className={styles.overview__fact}>
                  <dt>{t("average")}</dt>
                  <dd>{span(stats.averageSeconds, minutesLabel)}</dd>
                </div>
              </dl>
              <ul className={styles.overview__chips}>
                <li>{t("concertsCount", { count: stats.concerts })}</li>
                <li>{t("songsCount", { count: stats.songs })}</li>
                <li>{t("bandsCount", { count: stats.artists })}</li>
              </ul>
            </div>

            <figure className={styles.overview__heat}>
              <figcaption className={styles["overview__heat-caption"]}>{t("heatCaption")}</figcaption>
              <div className={styles.overview__grid} role="img" aria-label={t("heatLabel")}>
                {stats.heat.map((row, d) => (
                  <div key={d} className={styles["overview__grid-row"]}>
                    <span className={styles["overview__grid-day"]}>{t(`letters.${d}`)}</span>
                    {row.map((v, h) => (
                      <span key={h} className={styles.overview__cell} data-level={level(v, max)} />
                    ))}
                  </div>
                ))}
                <div className={styles["overview__grid-row"]}>
                  <span className={styles["overview__grid-day"]} />
                  {Array.from({ length: 24 }, (_, h) => (
                    <span key={h} className={styles["overview__grid-hour"]}>
                      {h % 2 === 0 ? h : ""}
                    </span>
                  ))}
                </div>
              </div>
            </figure>
          </div>

          <Heading as="h3" size="h3">
            {t("most")}
          </Heading>
          <ul className={styles.overview__cards}>
            {stats.top.map((a) => {
              const art = webArt(a.backdrop)
              const body = (
                <>
                  {art && <img className={styles["overview__card-art"]} src={art} alt="" loading="lazy" decoding="async" />}
                  <span className={styles["overview__card-time"]}>
                    {span(a.seconds, minutesLabel)} <span className={styles["overview__card-share"]}>{t("share", { share: a.share })}</span>
                  </span>
                  <span className={styles["overview__card-name"]}>
                    {a.name}
                    {a.genre && <span className={styles["overview__card-genre"]}>{a.genre}</span>}
                  </span>
                  <span className={styles["overview__card-posters"]}>
                    {a.posters.map((p) => (
                      <img key={p} className={styles["overview__card-poster"]} src={`/${p}`} alt="" loading="lazy" decoding="async" />
                    ))}
                  </span>
                </>
              )
              const slug = slugs[a.artistKey]
              return (
                <li key={a.artistKey}>
                  {slug ? (
                    <Link href={`/artists/${slug}`} className={styles.overview__card}>
                      {body}
                    </Link>
                  ) : (
                    <div className={styles.overview__card}>{body}</div>
                  )}
                </li>
              )
            })}
          </ul>
        </>
      )}
    </section>
  )
}
