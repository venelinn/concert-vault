import type { Metadata } from "next"
import { Library, Sparkles } from "lucide-react"
import { getTranslations } from "next-intl/server"
import { CollectionChoices } from "@/components/CollectionChoices"
import { CollectionSuggestions } from "@/components/CollectionSuggestions"
import { SettingsGroup, SettingsRow } from "@/components/SettingsGroup"
import { Heading } from "@/components/ui/Heading"
import { SERIES, type Category } from "@/lib/collections/definitions"
import { allCollections, collectionSuggestions, missingFacts } from "@/lib/collections/repo"
import { getDb } from "@/lib/db/connection"
import { EDITING_ENABLED } from "@/lib/edit-mode"
import styles from "../settings.module.scss"

export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("SettingsNav")
  return { title: t("item.collections") }
}

type ConcertInfo = { id: string; artist: string | null; title: string | null; venue: string | null; date: string | null }

// Collections (spec 012): which ones show under Playlists (here and on the TVs), and in editing
// builds the series and Documentary suggestions to answer.
export default async function CollectionsSettingsPage() {
  const t = await getTranslations("SettingsNav")
  const tc = await getTranslations("Collections")
  const db = getDb()
  const collections = allCollections(db)
  const order: Category[] = ["documentary", "folder", "series", "festival", "venue", "decade"]
  const groups = order
    .map((category) => ({ category, items: collections.filter((c) => c.category === category).map((c) => ({ id: c.id, name: c.name, count: c.concertIds.length, shown: c.shown })) }))
    .filter((g) => g.items.length > 0)

  let suggestions = null
  if (EDITING_ENABLED) {
    const found = collectionSuggestions(db)
    const ids = [...new Set([...found.series.map((s) => s.concertId), ...found.documentaries])]
    const info = new Map(
      (
        db
          .prepare(
            `SELECT id, COALESCE(artist_override, scanned_artist) AS artist, title, NULLIF(COALESCE(venue_override, scanned_venue), '') AS venue,
                    COALESCE(date_override, scanned_date) AS date
             FROM concert WHERE id IN (${ids.map(() => "?").join(",") || "NULL"})`,
          )
          .all(...ids) as ConcertInfo[]
      ).map((c) => [c.id, { ...c }]), // plain objects: SQLite rows can't go to client components
    )
    const seriesName = new Map(SERIES.map((s) => [s.slug, s.name]))
    suggestions = {
      series: found.series.flatMap((s) => {
        const concert = info.get(s.concertId)
        return concert ? [{ concert, series: s.series, seriesName: seriesName.get(s.series) ?? s.series, reasons: s.reasons }] : []
      }),
      documentaries: found.documentaries.flatMap((id) => info.get(id) ?? []),
      missing: missingFacts(db).length,
    }
  }

  return (
    <div className={styles.settings__page}>
      <header className={styles.settings__header}>
        <Heading as="h1" size="h1">
          {t("item.collections")}
        </Heading>
        <p className={styles.settings__lead}>{t("lead.collections")}</p>
      </header>
      <SettingsGroup id="collections-show" icon={Library} title={tc("showTitle")} description={tc("showDescription")} tone={4}>
        <SettingsRow>{groups.length > 0 ? <CollectionChoices groups={groups} /> : <p className={styles.settings__lead}>{tc("none")}</p>}</SettingsRow>
      </SettingsGroup>
      {suggestions && (
        <SettingsGroup id="collections-suggest" icon={Sparkles} title={tc("suggestTitle")} description={tc("suggestDescription")} tone={4} attention={suggestions.series.length + suggestions.documentaries.length > 0}>
          <CollectionSuggestions {...suggestions} />
        </SettingsGroup>
      )}
    </div>
  )
}
