import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import { getFormatter, getTranslations } from "next-intl/server"
import { Building2, Calendar, CircleAlert, Clock, Copy, HardDrive, Image, ListMusic, MapPin, MicVocal, NotebookPen, Ticket, User, Users } from "lucide-react"
import { BarList } from "@/components/BarList"
import { ColumnChart } from "@/components/ColumnChart"
import { MeterList, type MeterItem } from "@/components/MeterList"
import { SegmentedBar, type Segment } from "@/components/SegmentedBar"
import { InfoTip } from "@/components/InfoTip"
import { StatTile } from "@/components/StatTile"
import { WatchingOverview } from "@/components/WatchingOverview"
import { WatchingStats } from "@/components/WatchingStats"
import { Button } from "@/components/ui/Button"
import { Heading } from "@/components/ui/Heading"
import { Section } from "@/components/ui/Section"
import { cx } from "@/lib/cx"
import { getDb } from "@/lib/db/connection"
import { listBands } from "@/lib/db/bands"
import { VARIOUS_KEY } from "@/lib/various"
import { serializeCatalogState } from "@/lib/search/url-state"
import { EDITING_ENABLED } from "@/lib/edit-mode"
import { concertSuggestions, suggestionCount, venueFixCount } from "@/lib/fix/suggestions"
import { watchingStats } from "@/lib/history/stats"
import { STATS_PERIODS, tvStats } from "@/lib/history/tv-stats"
import { lengthBuckets } from "@/lib/stats/lengths"
import { COMPLETE_KEYS, libraryStats, type MissingFilter, type MissingKey } from "@/lib/stats/library"
import page from "../settings.module.scss"
import styles from "./stats.module.scss"

export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Stats")
  return { title: t("title") }
}

/** Catalog list of the concerts missing a detail (FR-068). */
const missingHref = (missing: MissingFilter) => `/catalog?${serializeCatalogState({ missing, group: false, view: "list" })}`

const DETAIL_ICONS = { artist: User, date: Calendar, venue: MapPin, city: Building2, cover: Image, band: MicVocal, setlist: ListMusic } as const
/** Counted in the headline but not needed for a concert to be fully detailed; listed last. */
const OPTIONAL_KEYS = ["city", "setlist"] as const
/** Chart slot per resolution: fixed, so a resolution keeps its colour whatever else is present. */
const RESOLUTION_TONES: Record<string, Segment["tone"]> = { "4K": 1, HD: 3, SD: 4 }

// Stats (FR-067, FR-068): what to fix when anything needs work (the headline share of details above the
// list of gaps), your watching, what the collection holds; with nothing to fix, the fix-up part goes last.
export default async function StatsPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const db = getDb()
  const asked = Number((await searchParams).days)
  // Your watching, as on the TV's stats screen: the last 7, 30 (default) or 180 days.
  const overview = tvStats(db, STATS_PERIODS.find((d) => d === asked) ?? 30)
  const stats = libraryStats(db)
  const lengths = lengthBuckets(db)
  // Various Artists (multi-artist events) isn't a band, so it isn't ranked with them.
  const bands = listBands(db, "concerts")
  const topArtists = bands.filter((b) => b.artistKey !== VARIOUS_KEY).slice(0, 8)
  // What the TVs' viewings add up to (spec 007 US2).
  const watching = watchingStats(db)
  const slugs = Object.fromEntries(bands.map((b) => [b.artistKey, b.slug]))
  if (stats.sources === 0 && stats.concerts === 0) redirect("/settings/sources")
  const t = await getTranslations("Stats")
  const format = await getFormatter()
  const n = (value: number) => format.number(value)
  const percentOf = (part: number, whole: number) => format.number(whole ? part / whole : 0, { style: "percent", maximumFractionDigits: 0 })
  const percent = (part: number) => percentOf(part, stats.concerts)
  const size =
    stats.bytes >= 1e12
      ? format.number(stats.bytes / 1e12, { style: "unit", unit: "terabyte", maximumFractionDigits: 1 })
      : format.number(stats.bytes / 1e9, { style: "unit", unit: "gigabyte", maximumFractionDigits: 0 })
  const hours = format.number(stats.seconds / 3600, { style: "unit", unit: "hour", unitDisplay: "long", maximumFractionDigits: 0 })
  const incomplete = stats.concerts - stats.complete
  // The headline: the share of all details filled in, the city and setlist included. Rounded down, so
  // it reads 100% only when nothing at all is left to do.
  const slots = stats.concerts * (COMPLETE_KEYS.length + OPTIONAL_KEYS.length)
  const gaps = [...COMPLETE_KEYS, ...OPTIONAL_KEYS].reduce((sum, key) => sum + stats.missing[key], 0)
  const score = slots ? Math.floor(((slots - gaps) / slots) * 100) : 0
  const scoreText = format.number(score / 100, { style: "percent", maximumFractionDigits: 0 })

  // Biggest gap first, so the list reads as a to-do list; the optional city and setlist go last.
  const detailKeys: Exclude<MissingKey, "files">[] = [...COMPLETE_KEYS].sort((a, b) => stats.missing[b] - stats.missing[a]) as Exclude<MissingKey, "files">[]
  // Suggested dates and venues (editing builds only, where they can be saved).
  const tSuggest = await getTranslations("Suggest")
  const suggestions = EDITING_ENABLED ? concertSuggestions(db) : []
  const meters: MeterItem[] = [...detailKeys, ...OPTIONAL_KEYS].map((key) => {
    const missing = stats.missing[key]
    const suggested = key === "date" ? suggestionCount(suggestions, "date") : key === "venue" ? venueFixCount(suggestions) : key === "band" ? suggestionCount(suggestions, "artist") : key === "city" ? suggestionCount(suggestions, "city") : 0
    const have = stats.concerts - missing
    const ignored = stats.ignored[key]
    const haveText = t("work.have", { have: n(have), total: n(stats.concerts), percent: percent(have) })
    return {
      key,
      icon: DETAIL_ICONS[key],
      label: t(`detail.${key}`),
      hint: t(`hint.${key}`),
      value: have,
      max: stats.concerts,
      // Ignored gaps (a home video with no venue) count as filled; say how many.
      display: ignored > 0 ? t("work.withIgnored", { have: haveText, count: ignored }) : haveText,
      action: missing > 0 ? { href: missingHref(key), label: t("work.missing", { count: missing }), ariaLabel: t(`without.${key}`, { count: missing }) } : undefined,
      doneLabel: t("work.done"),
      suggest: missing > 0 && suggested > 0 ? { href: "/settings/stats/suggestions", label: tSuggest("link", { count: suggested }) } : undefined,
    }
  })

  const resolutionTotal = stats.resolution.reduce((sum, b) => sum + b.count, 0)
  const segments: Segment[] = stats.resolution.map((b) => ({
    key: b.label,
    label: b.label,
    value: b.count,
    tone: RESOLUTION_TONES[b.label] ?? 4,
    share: percentOf(b.count, resolutionTotal),
    display: t("shareOf", { count: n(b.count), percent: percentOf(b.count, resolutionTotal) }),
  }))

  // What the page leads with: anything to fix first; otherwise your watching, then the collection,
  // with the (all done) fix-up part last. The optional city and setlist don't count as needing work.
  const needsWork = incomplete > 0 || stats.missing.files > 0 || stats.duplicateGroups > 0
  const collection = (
    <>
      <Heading as="h2" size="h2" className={styles.stats__divider}>
        {t("collectionTitle")}
      </Heading>

      <dl className={styles.stats__tiles}>
        <StatTile icon={Ticket} label={t("tile.concerts")} value={n(stats.concerts)} />
        <StatTile icon={Users} label={t("tile.artists")} value={n(stats.artists)} />
        <StatTile icon={Clock} label={t("tile.hours")} value={hours} />
        <StatTile icon={HardDrive} label={t("tile.size")} value={size} detail={t("tile.files", { count: stats.files })} />
        <StatTile icon={NotebookPen} label={t("tile.notes")} value={n(stats.withNotes)} />
      </dl>

      <div className={styles.stats__grid}>
        {segments.length > 0 && (
          <Section id="stats-resolution" title={t("resolution.title")} className={cx(styles.stats__card, styles["stats__card--tinted"])} actions={<InfoTip label={t("info.label", { topic: t("resolution.title") })}>{t("info.resolution")}</InfoTip>}>
            <p className={styles.stats__description}>{t("resolution.description")}</p>
            <SegmentedBar segments={segments} label={t("resolution.label", { summary: segments.map((s) => `${s.label} ${s.display}`).join(", ") })} />
          </Section>
        )}

        {stats.decades.length > 0 && (
          <Section id="stats-decades" title={t("decades.title")} className={cx(styles.stats__card, styles["stats__card--tinted"])}>
            <p className={styles.stats__description}>{t("decades.description")}</p>
            <ColumnChart
              label={t("decades.label")}
              columns={stats.decades.map((b) => ({ key: b.label, label: b.label, value: b.count, short: n(b.count), display: t("concerts", { count: b.count }) }))}
            />
          </Section>
        )}

        {lengths.some((b) => b.count > 0) && (
          <Section id="stats-lengths" title={t("lengths.title")} className={cx(styles.stats__card, styles["stats__card--tinted"])}>
            <p className={styles.stats__description}>{t("lengths.description")}</p>
            <ColumnChart
              label={t("lengths.label")}
              columns={lengths.map((b) => ({ key: b.key, label: t(`lengths.bucket.${b.key}`), value: b.count, short: n(b.count), display: t("concerts", { count: b.count }) }))}
            />
          </Section>
        )}

        {stats.highlights.length > 0 && (
          <Section id="stats-sound" title={t("highlights.title")} className={cx(styles.stats__card, styles["stats__card--tinted"])} actions={<InfoTip label={t("info.label", { topic: t("highlights.title") })}>{t("info.highlights")}</InfoTip>}>
            <p className={styles.stats__description}>{t("highlights.description")}</p>
            <BarList
              max={stats.concerts}
              items={stats.highlights.map((h) => ({ key: h.key, label: t(`highlight.${h.key}`), value: h.count, display: t("shareOf", { count: n(h.count), percent: percent(h.count) }) }))}
            />
          </Section>
        )}

        {topArtists.length > 0 && (
          <Section id="stats-artists" title={t("artists.title")} className={cx(styles.stats__card, styles["stats__card--tinted"])}>
            <p className={styles.stats__description}>{t("artists.description")}</p>
            <BarList
              items={topArtists.map((b) => ({
                key: b.artistKey,
                label: b.name,
                value: b.concerts,
                display: t("concerts", { count: b.concerts }),
                link: { href: `/artists/${b.slug}`, label: t("openArtist", { name: b.name }) },
              }))}
            />
          </Section>
        )}

        {stats.genres.length > 0 && (
          <Section id="stats-genres" title={t("genres.title")} className={cx(styles.stats__card, styles["stats__card--tinted"])} actions={<InfoTip label={t("info.label", { topic: t("genres.title") })}>{t("info.genres")}</InfoTip>}>
            <p className={styles.stats__description}>{t("genres.description")}</p>
            <BarList
              items={stats.genres.map((b) => ({
                key: b.label,
                label: b.label,
                value: b.count,
                display: t("concerts", { count: b.count }),
                link: { href: `/catalog?${serializeCatalogState({ genres: [b.label] })}`, label: t("openGenre", { genre: b.label }) },
              }))}
            />
          </Section>
        )}

        {stats.cities.length > 0 && (
          <Section id="stats-cities" title={t("cities.title")} className={cx(styles.stats__card, styles["stats__card--tinted"])}>
            <p className={styles.stats__description}>{t("cities.description")}</p>
            <BarList
              items={stats.cities.map((b) => ({
                key: b.label,
                label: b.label,
                value: b.count,
                display: t("concerts", { count: b.count }),
                link: { href: `/catalog?${serializeCatalogState({ q: b.label })}`, label: t("openCity", { city: b.label }) },
              }))}
            />
            {stats.missing.city > stats.withCity && (
              <p className={styles.stats__note}>
                {t("cities.few")}{" "}
                <Link href={missingHref("city")} className={styles.stats__link}>
                  {t("cities.fill")}
                </Link>
              </p>
            )}
          </Section>
        )}

        {stats.sourceCounts.length > 1 && (
          <Section id="stats-sources" title={t("sources.title")} className={cx(styles.stats__card, styles["stats__card--tinted"])}>
            <p className={styles.stats__description}>{t("sources.description")}</p>
            <BarList items={stats.sourceCounts.map((b) => ({ key: b.label, label: b.label, value: b.count, display: t("concerts", { count: b.count }) }))} />
          </Section>
        )}
      </div>
    </>
  )

  const watchingParts = (
    <>
      <WatchingOverview stats={overview} slugs={slugs} />

      <WatchingStats stats={watching} cardClassName={cx(styles.stats__card, styles["stats__card--tinted"])} gridClassName={styles.stats__grid} />
    </>
  )

  const fixUp = (
    <>
      <Heading as="h2" size="h2" className={styles.stats__divider}>
        {t("work.sectionTitle")}
      </Heading>

      <div className={styles.stats__overview}>
        {/* The whole percent drives the card's colour in CSS (red → amber → green). */}
        <section className={styles.stats__hero} aria-labelledby="stats-hero-label" data-percent={score}>
          <div className={styles["stats__hero-top"]}>
            <p id="stats-hero-label" className={styles["stats__hero-label"]}>
              {t("hero.label")}
            </p>
            <InfoTip label={t("info.label", { topic: t("hero.label") })}>{t("info.hero")}</InfoTip>
          </div>
          <p className={styles["stats__hero-value"]}>{scoreText}</p>
          <progress className={styles.stats__meter} max={slots} value={slots - gaps} aria-label={t("hero.meter")} aria-valuetext={scoreText} />
          <p className={styles["stats__hero-summary"]}>
            {incomplete > 0
              ? t("hero.summary", { complete: stats.complete, total: stats.concerts })
              : stats.missing.setlist > 0 && stats.missing.city > 0
                ? t("hero.optionalLeft", { setlists: stats.missing.setlist, cities: stats.missing.city })
                : stats.missing.setlist > 0
                ? t("hero.setlistLeft", { count: stats.missing.setlist })
                : stats.missing.city > 0
                  ? t("hero.cityLeft", { count: stats.missing.city })
                  : t("hero.allDone")}
          </p>
          {incomplete > 0 && <Button href={missingHref("incomplete")} variant="primary" isRounded label={t("hero.fix", { count: incomplete })} />}
        </section>

        <Section id="stats-work" title={t("work.title")} className={styles.stats__card} actions={<InfoTip label={t("info.label", { topic: t("work.title") })}>{t("info.work")}</InfoTip>}>
          <p className={styles.stats__description}>{t("work.description")}</p>
          {(stats.missing.files > 0 || stats.duplicateGroups > 0) && (
            <ul className={styles.stats__alerts}>
              {stats.missing.files > 0 && (
                <li>
                  <Link href={missingHref("files")} className={styles.stats__alert}>
                    <CircleAlert className={styles["stats__alert-icon"]} aria-hidden="true" />
                    {t("missingFiles", { count: stats.missing.files })}
                  </Link>
                </li>
              )}
              {stats.duplicateGroups > 0 && (
                <li>
                  <Link href="/duplicates" className={styles.stats__alert}>
                    <Copy className={styles["stats__alert-icon"]} aria-hidden="true" />
                    {t("duplicates", { count: stats.duplicateGroups })}
                  </Link>
                </li>
              )}
            </ul>
          )}
          <MeterList items={meters} />
        </Section>
      </div>
    </>
  )

  return (
    <div className={page.settings__page}>
      <header className={styles.stats__header}>
        <Heading as="h1" size="h1">
          {t("title")}
        </Heading>
        <p className={styles.stats__lead}>{t("lead")}</p>
      </header>

      {needsWork && fixUp}
      {watchingParts}
      {collection}
      {!needsWork && fixUp}
    </div>
  )
}
