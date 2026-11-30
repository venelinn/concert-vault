import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { getTranslations } from "next-intl/server"
import { BandGrid, type BandCard } from "@/components/BandGrid"
import { BandSortSelect } from "@/components/BandSortSelect"
import { MergeSuggestions } from "@/components/MergeSuggestions"
import { EDITING_ENABLED } from "@/lib/edit-mode"
import { mergeSuggestions } from "@/lib/fix/merge"
import { Heading } from "@/components/ui/Heading"
import { artistArtFor, postersFor } from "@/lib/artwork/repo"
import { listBands, type BandSort } from "@/lib/db/bands"
import { getDb } from "@/lib/db/connection"
import { sourceCount } from "@/lib/db/queries"
import pageStyles from "../page.module.scss"
import styles from "./page.module.scss"

export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Bands")
  return { title: t("title") }
}

type ArtistsPageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default async function ArtistsPage({ searchParams }: ArtistsPageProps) {
  const db = getDb()
  if (sourceCount(db) === 0) redirect("/settings/sources")
  const raw = (await searchParams).sort
  const sort: BandSort = raw === "concerts" || raw === "added" ? raw : "name"
  const bands = listBands(db, sort)
  const art = artistArtFor(db, bands.map((b) => b.artistKey))
  const fallbacks = postersFor(db, bands.map((b) => b.latestConcertId))
  const cards: BandCard[] = bands.map((b) => ({
    slug: b.slug,
    name: b.name,
    artistKey: b.artistKey,
    concerts: b.concerts,
    genre: b.genre,
    image: art.get(b.artistKey)?.photo ?? fallbacks.get(b.latestConcertId) ?? null,
  }))
  const t = await getTranslations("Bands")
  const byKey = new Map(cards.map((c) => [c.artistKey, c]))
  const pairs = EDITING_ENABLED
    ? mergeSuggestions(db).flatMap((s) => {
        const from = byKey.get(s.from.artistKey)
        const to = byKey.get(s.to.artistKey)
        return from && to ? [{ from, to }] : []
      })
    : []

  return (
    <div className={pageStyles.page}>
      <div className={styles.header}>
        <Heading as="h1" size="h1">
          {t("title")}
        </Heading>
        <p className={styles.header__count}>{t("count", { count: bands.length })}</p>
        <BandSortSelect value={sort} />
      </div>
      <MergeSuggestions pairs={pairs} />
      <BandGrid bands={cards} />
    </div>
  )
}
