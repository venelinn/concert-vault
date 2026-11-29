import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"
import { BandGrid, type BandCard } from "@/components/BandGrid"
import { Heading } from "@/components/ui/Heading"
import { artistArtFor, postersFor } from "@/lib/artwork/repo"
import { listBands } from "@/lib/db/bands"
import { getDb } from "@/lib/db/connection"
import pageStyles from "../page.module.scss"
import styles from "./page.module.scss"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Bands")
  return { title: t("title") }
}

// Published copy of the bands page (A–Z; there is no server to re-sort).
export default async function PublishedArtistsPage() {
  const db = getDb()
  const bands = listBands(db, "name")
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
  return (
    <div className={pageStyles.page}>
      <div className={styles.header}>
        <Heading as="h1" size="h1">
          {t("title")}
        </Heading>
        <p className={styles.header__count}>{t("count", { count: bands.length })}</p>
      </div>
      <BandGrid bands={cards} />
    </div>
  )
}
