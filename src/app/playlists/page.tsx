import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"
import { ListMusic, SlidersHorizontal } from "lucide-react"
import { NewPlaylistButton } from "@/components/NewPlaylistButton"
import { PlaylistGrid } from "@/components/PlaylistGrid"
import { Button } from "@/components/ui/Button"
import { EmptyState } from "@/components/ui/EmptyState"
import { Heading } from "@/components/ui/Heading"
import { getDb } from "@/lib/db/connection"
import { collectionCards, playlistCards } from "@/lib/playlists/view"
import styles from "../page.module.scss"
import local from "./page.module.scss"

export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Playlists")
  return { title: t("title") }
}

// Playlists (spec 011 US4): the owner's playlists, newest change first; then the collections the
// owner chose to show (spec 012).
export default async function PlaylistsPage() {
  const t = await getTranslations("Playlists")
  const db = getDb()
  const cards = playlistCards(db)
  const collections = collectionCards(db)
  return (
    <div className={styles.page}>
      <div className={local.playlists__head}>
        <Heading as="h1" size="h1">
          {t("title")}
        </Heading>
        <NewPlaylistButton />
      </div>
      {cards.length === 0 ? <EmptyState icon={ListMusic} title={t("noneTitle")} description={t("noneDescription")} bordered /> : <PlaylistGrid playlists={cards} />}
      {collections.length > 0 && (
        <section className={local.playlists__collections} aria-labelledby="collections-title">
          <div className={local.playlists__head}>
            <Heading as="h2" size="h2" id="collections-title">
              {t("collectionsTitle")}
            </Heading>
            <Button icon={SlidersHorizontal} label={t("collectionsChoose")} variant="ghost" size="sm" href="/settings/collections" />
          </div>
          <PlaylistGrid playlists={collections} />
        </section>
      )}
    </div>
  )
}
