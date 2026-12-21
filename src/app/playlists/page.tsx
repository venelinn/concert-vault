import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"
import { ListMusic } from "lucide-react"
import { NewPlaylistButton } from "@/components/NewPlaylistButton"
import { PlaylistGrid } from "@/components/PlaylistGrid"
import { EmptyState } from "@/components/ui/EmptyState"
import { Heading } from "@/components/ui/Heading"
import { getDb } from "@/lib/db/connection"
import { playlistCards } from "@/lib/playlists/view"
import styles from "../page.module.scss"
import local from "./page.module.scss"

export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Playlists")
  return { title: t("title") }
}

// Playlists (spec 011 US4): Most played songs, then the owner's playlists, newest change first.
export default async function PlaylistsPage() {
  const t = await getTranslations("Playlists")
  const cards = playlistCards(getDb())
  return (
    <div className={styles.page}>
      <div className={local.playlists__head}>
        <Heading as="h1" size="h1">
          {t("title")}
        </Heading>
        <NewPlaylistButton />
      </div>
      {cards.length === 0 ? <EmptyState icon={ListMusic} title={t("noneTitle")} description={t("noneDescription")} bordered /> : <PlaylistGrid playlists={cards} />}
    </div>
  )
}
