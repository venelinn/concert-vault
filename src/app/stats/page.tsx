import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import { getFormatter, getTranslations } from "next-intl/server"
import { BarList } from "@/components/BarList"
import { StatTile } from "@/components/StatTile"
import { Heading } from "@/components/ui/Heading"
import { Section } from "@/components/ui/Section"
import { getDb } from "@/lib/db/connection"
import { listBands } from "@/lib/db/bands"
import { serializeCatalogState } from "@/lib/search/url-state"
import { COMPLETE_KEYS, libraryStats, type MissingFilter } from "@/lib/stats/library"
import page from "../page.module.scss"
import styles from "./stats.module.scss"

export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Stats")
  return { title: t("title") }
}

/** Catalog list of the concerts missing a detail (FR-068). */
const missingHref = (missing: MissingFilter) => `/catalog?${serializeCatalogState({ missing, group: false, view: "list" })}`

// Stats (FR-067, FR-068): totals, how complete the catalog's details are, and what it holds.
export default async function StatsPage() {
  const db = getDb()
  const stats = libraryStats(db)
  const topArtists = listBands(db, "concerts").slice(0, 10)
  if (stats.sources === 0 && stats.concerts === 0) redirect("/sources")
  const t = await getTranslations("Stats")
  const format = await getFormatter()
  const n = (value: number) => format.number(value)
  const percent = (part: number) => format.number(stats.concerts ? part / stats.concerts : 0, { style: "percent", maximumFractionDigits: 0 })
  const size =
    stats.bytes >= 1e12
      ? format.number(stats.bytes / 1e12, { style: "unit", unit: "terabyte", maximumFractionDigits: 1 })
      : format.number(stats.bytes / 1e9, { style: "unit", unit: "gigabyte", maximumFractionDigits: 0 })
  const hours = format.number(stats.seconds / 3600, { style: "unit", unit: "hour", unitDisplay: "long", maximumFractionDigits: 0 })

  const details = [...COMPLETE_KEYS, "setlist" as const].map((key) => {
    const have = stats.concerts - stats.missing[key]
    return {
      key,
      label: t(`detail.${key}`),
      value: have,
      display: t("haveOf", { have: n(have), total: n(stats.concerts), percent: percent(have) }),
      link: stats.missing[key] > 0 ? { href: missingHref(key), label: t(`without.${key}`, { count: stats.missing[key] }) } : undefined,
    }
  })
  const incomplete = stats.concerts - stats.complete

  return (
    <div className={page.page}>
      <Heading as="h1" size="h1">
        {t("title")}
      </Heading>

      <dl className={styles.stats__tiles}>
        <StatTile label={t("tile.concerts")} value={n(stats.concerts)} />
        <StatTile label={t("tile.artists")} value={n(stats.artists)} />
        <StatTile label={t("tile.complete")} value={percent(stats.complete)} detail={t("tile.completeDetail", { count: stats.complete, total: stats.concerts })} />
        <StatTile label={t("tile.hours")} value={hours} />
        <StatTile label={t("tile.size")} value={size} detail={t("tile.files", { count: stats.files })} />
        <StatTile label={t("tile.notes")} value={n(stats.withNotes)} />
      </dl>

      <div className={styles.stats__grid}>
        <Section id="stats-complete" title={t("completeTitle")} className={styles.stats__wide}>
          <p className={styles.stats__note}>{t("completeDescription")}</p>
          <BarList
            variant="measure"
            max={stats.concerts}
            items={[
              {
                key: "complete",
                label: t("detail.complete"),
                value: stats.complete,
                display: t("haveOf", { have: n(stats.complete), total: n(stats.concerts), percent: percent(stats.complete) }),
                link: incomplete > 0 ? { href: missingHref("incomplete"), label: t("without.complete", { count: incomplete }) } : undefined,
              },
              ...details,
            ]}
          />
          {(stats.missing.files > 0 || stats.duplicateGroups > 0) && (
            <ul className={styles.stats__alerts}>
              {stats.missing.files > 0 && (
                <li>
                  <Link href={missingHref("files")} className={styles.stats__alert}>
                    {t("missingFiles", { count: stats.missing.files })}
                  </Link>
                </li>
              )}
              {stats.duplicateGroups > 0 && (
                <li>
                  <Link href="/duplicates" className={styles.stats__alert}>
                    {t("duplicates", { count: stats.duplicateGroups })}
                  </Link>
                </li>
              )}
            </ul>
          )}
        </Section>

        {stats.resolution.length > 0 && (
          <Section id="stats-resolution" title={t("resolutionTitle")}>
            <BarList items={stats.resolution.map((b) => ({ key: b.label, label: b.label, value: b.count, display: n(b.count) }))} />
          </Section>
        )}

        {stats.highlights.length > 0 && (
          <Section id="stats-sound" title={t("highlightsTitle")}>
            <BarList items={stats.highlights.map((h) => ({ key: h.key, label: t(`highlight.${h.key}`), value: h.count, display: n(h.count) }))} />
          </Section>
        )}

        {stats.decades.length > 0 && (
          <Section id="stats-decades" title={t("decadesTitle")}>
            <BarList items={stats.decades.map((b) => ({ key: b.label, label: b.label, value: b.count, display: n(b.count) }))} />
          </Section>
        )}

        {topArtists.length > 0 && (
          <Section id="stats-artists" title={t("artistsTitle")}>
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
          <Section id="stats-genres" title={t("genresTitle")}>
            <BarList
              items={stats.genres.map((b) => ({
                key: b.label,
                label: b.label,
                value: b.count,
                display: t("concerts", { count: b.count }),
                link: { href: `/catalog?${serializeCatalogState({ genre: b.label })}`, label: t("openGenre", { genre: b.label }) },
              }))}
            />
          </Section>
        )}

        {stats.sourceCounts.length > 1 && (
          <Section id="stats-sources" title={t("sourcesTitle")}>
            <BarList items={stats.sourceCounts.map((b) => ({ key: b.label, label: b.label, value: b.count, display: t("concerts", { count: b.count }) }))} />
          </Section>
        )}
      </div>
    </div>
  )
}
