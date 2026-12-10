import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { getFormatter, getTranslations } from "next-intl/server"
import { Clock, Disc3, Eye, Ticket, Trophy } from "lucide-react"
import { BarList } from "@/components/BarList"
import { StatTile } from "@/components/StatTile"
import { durationFormatter } from "@/components/WatchingStats"
import { Breadcrumbs } from "@/components/ui/Breadcrumbs"
import { Heading } from "@/components/ui/Heading"
import { Section } from "@/components/ui/Section"
import { cx } from "@/lib/cx"
import { getDb } from "@/lib/db/connection"
import { listBands } from "@/lib/db/bands"
import { yearSummary } from "@/lib/history/stats"
import { concertHref } from "@/lib/slug"
import page from "../../../settings.module.scss"
import styles from "../../stats.module.scss"

export const dynamic = "force-dynamic"

type Props = { params: Promise<{ year: string }> }

const parseYear = (raw: string) => (/^\d{4}$/.test(raw) ? Number(raw) : null)

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations("Stats.year")
  const year = parseYear((await params).year)
  return { title: year ? t("title", { year: String(year) }) : t("fallback") }
}

// "Your year in concerts" (spec 007 FR-009).
export default async function YearPage({ params }: Props) {
  const year = parseYear((await params).year)
  if (!year) notFound()
  const db = getDb()
  const summary = yearSummary(db, year)
  if (!summary) notFound()
  const t = await getTranslations("Stats.year")
  const tStats = await getTranslations("Stats")
  const tWatching = await getTranslations("Stats.watching")
  const format = await getFormatter()
  const duration = await durationFormatter()
  const slugs = Object.fromEntries(listBands(db).map((b) => [b.artistKey, b.slug]))
  const card = cx(styles.stats__card, styles["stats__card--tinted"])
  const longest = summary.longest
  const longestName = longest ? [longest.artist, longest.title].filter(Boolean).join(" · ") || tWatching("unknown") : null

  return (
    <div className={page.settings__page}>
      <Breadcrumbs label={t("breadcrumbs")} items={[{ href: "/settings/stats", label: tStats("title") }, { label: String(year) }]} />
      <header className={styles.stats__header}>
        <Heading as="h1" size="h1">
          {t("title", { year: String(year) })}
        </Heading>
        <p className={styles.stats__lead}>{t("lead", { count: summary.concerts })}</p>
      </header>

      <dl className={styles.stats__tiles}>
        <StatTile icon={Clock} label={tWatching("tile.time")} value={duration(summary.seconds)} />
        <StatTile icon={Eye} label={tWatching("tile.viewings")} value={format.number(summary.viewings)} />
        <StatTile icon={Ticket} label={t("concerts")} value={format.number(summary.concerts)} />
        {summary.decade && <StatTile icon={Disc3} label={t("decade")} value={summary.decade.label} detail={duration(summary.decade.seconds)} />}
        {longest && longestName && <StatTile icon={Trophy} label={t("longest")} value={duration(longest.seconds)} detail={longestName} />}
      </dl>

      <div className={styles.stats__grid}>
        <Section id="year-artists" title={tWatching("artists.title")} className={card}>
          <BarList
            items={summary.topArtists.map((a) => ({
              key: a.key,
              label: a.label,
              value: a.viewings,
              display: tWatching("viewingsTime", { count: a.viewings, time: duration(a.seconds) }),
              link: a.artistKey && slugs[a.artistKey] ? { href: `/artists/${slugs[a.artistKey]}`, label: tWatching("openArtist", { name: a.label }) } : undefined,
            }))}
          />
        </Section>
        {summary.topSongs.length > 0 && (
          <Section id="year-songs" title={tWatching("songs.title")} className={card}>
            <BarList items={summary.topSongs.map((s) => ({ key: s.key, label: s.detail ? tWatching("songBy", { song: s.label, artist: s.detail }) : s.label, value: s.viewings, display: tWatching("reached", { count: s.viewings }) }))} />
          </Section>
        )}
        {longest && longestName && (
          <Section id="year-longest" title={t("longest")} className={card}>
            <BarList
              items={[
                {
                  key: longest.concertId,
                  label: longestName,
                  value: longest.seconds,
                  display: `${duration(longest.seconds)} · ${format.dateTime(new Date(longest.at), { day: "numeric", month: "long" })}`,
                  link: { href: concertHref({ id: longest.concertId, artist: longest.artist, title: longest.title, venue: null, date: longest.date }), label: tWatching("openConcert", { name: longestName }) },
                },
              ]}
            />
          </Section>
        )}
      </div>
    </div>
  )
}
