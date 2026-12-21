import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"
import { Clapperboard } from "lucide-react"
import { getSources } from "@/actions/sources"
import { myListAction } from "@/components/MyListButton"
import { PlaylistGrid } from "@/components/PlaylistGrid"
import { PosterGrid } from "@/components/PosterGrid"
import { EmptyState } from "@/components/ui/EmptyState"
import { Heading } from "@/components/ui/Heading"
import { postersFor } from "@/lib/artwork/repo"
import { getDb } from "@/lib/db/connection"
import { catalogItemsByIds } from "@/lib/db/queries"
import { listIds } from "@/lib/db/watchlist"
import type { PlaylistCardView } from "@/lib/playlists/view"
import { documentaryFilmIds, showCards } from "@/lib/shows/view"
import styles from "../page.module.scss"
import local from "./page.module.scss"

export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Documentaries")
  return { title: t("title") }
}

// Documentaries (spec 013 FR-003): TV shows first, as cards that open the show's episodes; then the
// documentary films that aren't episodes of a show.
export default async function DocumentariesPage() {
  const t = await getTranslations("Documentaries")
  const db = getDb()
  const shows: PlaylistCardView[] = showCards(db).map((s) => ({
    id: s.id,
    name: s.name,
    description: null,
    auto: true,
    count: s.episodes,
    seconds: s.seconds,
    covers: s.covers,
    coverArtist: null,
    href: `/shows/${s.id}`,
    meta: s.seasons > 1 ? `${t("seasons", { count: s.seasons })} · ${t("episodes", { count: s.episodes })}` : t("episodes", { count: s.episodes }),
  }))
  // Everything here is a documentary: no "Documentary" badge on each card.
  const films = catalogItemsByIds(db, documentaryFilmIds(db)).map((f) => ({ ...f, film: false }))
  const posters = Object.fromEntries(postersFor(db, films.map((f) => f.id)))
  const action = myListAction(listIds(db))
  const offline = (await getSources()).filter((s) => !s.online).map((s) => s.id)
  return (
    <div className={styles.page}>
      <Heading as="h1" size="h1">
        {t("title")}
      </Heading>
      {shows.length === 0 && films.length === 0 && <EmptyState icon={Clapperboard} title={t("noneTitle")} description={t("noneDescription")} bordered />}
      {shows.length > 0 && (
        <section className={local.documentaries__section} aria-labelledby="shows-title">
          <Heading as="h2" size="h2" id="shows-title">
            {t("showsTitle")}
          </Heading>
          <PlaylistGrid playlists={shows} />
        </section>
      )}
      {films.length > 0 && (
        <section className={local.documentaries__section} aria-labelledby="films-title">
          <Heading as="h2" size="h2" id="films-title">
            {t("filmsTitle")}
          </Heading>
          <PosterGrid items={films} posters={posters} offlineSourceIds={offline} action={action} />
        </section>
      )}
    </div>
  )
}
