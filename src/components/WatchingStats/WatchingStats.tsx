import { CalendarDays, Clock, Eye, Ticket } from "lucide-react"
import { getFormatter, getTranslations } from "next-intl/server"
import { BarList } from "@/components/BarList"
import { ClearHistoryButton } from "@/components/ClearHistoryButton"
import { ColumnChart } from "@/components/ColumnChart"
import { StatTile } from "@/components/StatTile"
import { Button } from "@/components/ui/Button"
import { Heading } from "@/components/ui/Heading"
import { Section } from "@/components/ui/Section"
import { cx } from "@/lib/cx"
import type { Top, WatchingStats as Stats } from "@/lib/history/stats"
import { concertHref } from "@/lib/slug"
import styles from "./WatchingStats.module.scss"

type WatchingStatsProps = {
  stats: Stats
  /** Band page slug by artist key, for links. */
  slugs: Record<string, string>
  /** The Stats page's card and grid classes, so this section matches the rest of the page. */
  cardClassName: string
  gridClassName: string
}

/** Watched time as people say it: "3 h", "45 min". */
export async function durationFormatter() {
  const format = await getFormatter()
  return (seconds: number) =>
    seconds >= 3600
      ? format.number(seconds / 3600, { style: "unit", unit: "hour", maximumFractionDigits: seconds >= 36000 ? 0 : 1 })
      : format.number(Math.round(seconds / 60), { style: "unit", unit: "minute" })
}

// Stats → Watching (spec 007 US2): what the TVs' viewings add up to.
export async function WatchingStats({ stats, slugs, cardClassName, gridClassName }: WatchingStatsProps) {
  const t = await getTranslations("Stats.watching")
  const format = await getFormatter()
  const duration = await durationFormatter()
  const n = (v: number) => format.number(v)
  const card = cx(cardClassName, styles.watching__card)

  const header = (
    <header className={styles.watching__header}>
      <Heading as="h2" size="h2" id="watching-title">
        {t("title")}
      </Heading>
      <p className={styles.watching__lead}>{t("lead")}</p>
    </header>
  )

  if (stats.viewings === 0) {
    return (
      <section className={styles.watching} aria-labelledby="watching-title">
        {header}
        <p className={styles.watching__empty}>
          {t("empty")}
        </p>
      </section>
    )
  }

  const shareSeen = format.number(stats.catalog ? stats.seen / stats.catalog : 0, { style: "percent", maximumFractionDigits: 0 })
  const viewingsTime = (top: Top) => t("viewingsTime", { count: top.viewings, time: duration(top.seconds) })
  const weekLabel = (d: Date) => format.dateTime(d, { day: "numeric", month: "short" })
  const monthLabel = (d: Date) => format.dateTime(d, { month: "short" })
  const concertLink = (top: Top) =>
    top.concertId
      ? { href: concertHref({ id: top.concertId, artist: top.label, title: null, venue: null, date: null }), label: t("openConcert", { name: top.label }) }
      : undefined

  return (
    <section className={styles.watching} aria-labelledby="watching-title">
      {header}

      <dl className={styles.watching__tiles}>
        <StatTile icon={Clock} label={t("tile.time")} value={duration(stats.seconds)} />
        <StatTile icon={Eye} label={t("tile.viewings")} value={n(stats.viewings)} />
        <StatTile icon={Ticket} label={t("tile.seen")} value={n(stats.seen)} detail={t("tile.seenShare", { percent: shareSeen })} />
      </dl>

      <div className={gridClassName}>
        <Section id="watching-weeks" title={t("weeks.title")} className={card}>
          <ColumnChart
            label={t("weeks.label")}
            columns={stats.weeks.map((w) => ({ key: w.key, label: weekLabel(w.start), value: w.seconds, short: w.seconds ? duration(w.seconds) : "", display: t("weekOf", { week: weekLabel(w.start), time: duration(w.seconds) }) }))}
          />
        </Section>

        <Section id="watching-months" title={t("months.title")} className={card}>
          <ColumnChart
            label={t("months.label")}
            columns={stats.months.map((m) => ({ key: m.key, label: monthLabel(m.start), value: m.seconds, short: m.seconds ? duration(m.seconds) : "", display: t("monthOf", { month: format.dateTime(m.start, { month: "long", year: "numeric" }), time: duration(m.seconds) }) }))}
          />
        </Section>

        <Section id="watching-artists" title={t("artists.title")} className={card}>
          <BarList
            items={stats.topArtists.map((a) => ({
              key: a.key,
              label: a.label,
              value: a.viewings,
              display: viewingsTime(a),
              link: a.artistKey && slugs[a.artistKey] ? { href: `/artists/${slugs[a.artistKey]}`, label: t("openArtist", { name: a.label }) } : undefined,
            }))}
          />
        </Section>

        <Section id="watching-concerts" title={t("concerts.title")} className={card}>
          <BarList
            items={stats.topConcerts.map((c) => ({
              key: c.key,
              label: c.detail ? `${c.label} · ${c.detail}` : c.label,
              value: c.viewings,
              display: c.concertId ? viewingsTime(c) : `${viewingsTime(c)} · ${t("gone")}`,
              link: concertLink(c),
            }))}
          />
        </Section>

        {stats.topSongs.length > 0 && (
          <Section id="watching-songs" title={t("songs.title")} className={card}>
            <BarList items={stats.topSongs.map((s) => ({ key: s.key, label: s.detail ? t("songBy", { song: s.label, artist: s.detail }) : s.label, value: s.viewings, display: t("reached", { count: s.viewings }) }))} />
          </Section>
        )}

        {stats.unfinished.length > 0 && (
          <Section id="watching-unfinished" title={t("unfinished.title")} className={card}>
            <p className={styles.watching__description}>{t("unfinished.description")}</p>
            <BarList
              max={100}
              items={stats.unfinished.map((u) => {
                const name = [u.artist, u.title].filter(Boolean).join(" · ") || t("unknown")
                const percent = u.share === null ? null : Math.round(u.share * 100)
                return {
                  key: u.concertId,
                  label: name,
                  value: percent ?? 0,
                  display: [percent === null ? null : t("percentIn", { percent: format.number((percent ?? 0) / 100, { style: "percent" }) }), format.dateTime(new Date(u.at), { day: "numeric", month: "short" })].filter(Boolean).join(" · "),
                  link: { href: concertHref({ id: u.concertId, artist: u.artist, title: u.title, venue: null, date: u.date }), label: t("openConcert", { name }) },
                }
              })}
            />
          </Section>
        )}
      </div>

      <footer className={styles.watching__footer}>
        {stats.years.length > 0 && (
          <nav aria-label={t("years.label")} className={styles.watching__years}>
            {stats.years.map((y) => (
              <Button key={y} href={`/settings/stats/year/${y}`} icon={CalendarDays} variant="secondary" size="sm" isRounded label={t("years.link", { year: String(y) })} />
            ))}
          </nav>
        )}
        <ClearHistoryButton />
      </footer>
    </section>
  )
}
