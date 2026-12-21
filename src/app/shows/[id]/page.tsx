import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { getTranslations } from "next-intl/server"
import { getSources } from "@/actions/sources"
import { BandArtworkModal } from "@/components/BandArtworkModal"
import { PlayButton } from "@/components/PlayButton"
import { ShowEpisodes } from "@/components/ShowEpisodes"
import { ShowHero } from "@/components/ShowHero"
import { ShowLookupButton } from "@/components/ShowLookupButton"
import { getDb } from "@/lib/db/connection"
import { stmt } from "@/lib/db/statements"
import { EDITING_ENABLED } from "@/lib/edit-mode"
import { showView } from "@/lib/shows/view"
import styles from "./page.module.scss"

export const dynamic = "force-dynamic"

type ShowPageProps = { params: Promise<{ id: string }> }

export async function generateMetadata({ params }: ShowPageProps): Promise<Metadata> {
  const view = showView(getDb(), (await params).id)
  return view ? { title: view.name } : {}
}

// One TV show (spec 013 US1): a streaming-style header (an episode's frame, the show's name, facts, what
// it's about, Play for the next episode), then its episodes with their frames and descriptions.
export default async function ShowPage({ params }: ShowPageProps) {
  const { id } = await params
  const db = getDb()
  const view = showView(db, id)
  if (!view) notFound()
  const t = await getTranslations("Documentaries")
  const tPlaylists = await getTranslations("Playlists")
  const minutes = Math.round(view.seconds / 60)
  const hours = Math.floor(minutes / 60)
  const length = view.seconds > 0 ? (hours > 0 ? tPlaylists("lengthHours", { hours, minutes: minutes % 60 }) : tPlaylists("lengthMinutes", { minutes })) : null
  const meta = [view.years, view.seasons > 1 ? t("seasons", { count: view.seasons }) : null, t("episodes", { count: view.episodes.length }), length].filter((m): m is string => Boolean(m))
  const next = view.next
  const sourceId = next ? (stmt(db, "SELECT source_id FROM concert WHERE id = ?").get(next.concertId) as { source_id: string } | undefined)?.source_id : undefined
  const online = sourceId ? (await getSources()).some((s) => s.id === sourceId && s.online) : false
  const nextLabel = next ? t("next", { episode: `${t("episodeCode", { season: next.season, episode: next.episode })} ${next.name ?? ""}`.trim() }) : null
  return (
    <div className={styles.show}>
      <ShowHero
        name={view.name}
        plot={view.plot}
        meta={meta}
        backdrop={view.backdrop}
        next={nextLabel}
        actions={
          <>
            {next && <PlayButton concertId={next.concertId} available={online} />}
            {EDITING_ENABLED && <BandArtworkModal showId={view.id} name={view.name} triggerVariant="ghost" />}
            {EDITING_ENABLED && <ShowLookupButton showId={view.id} />}
          </>
        }
      />
      <div className={styles.show__body}>
        <ShowEpisodes episodes={view.episodes} nextId={next?.concertId ?? null} bySeason={view.seasons > 1} />
      </div>
    </div>
  )
}
