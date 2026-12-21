import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { getTranslations } from "next-intl/server"
import { getSources } from "@/actions/sources"
import { PlayButton } from "@/components/PlayButton"
import { PlaylistCover } from "@/components/PlaylistCover"
import { ShowEpisodes } from "@/components/ShowEpisodes"
import { Breadcrumbs } from "@/components/ui/Breadcrumbs"
import { Heading } from "@/components/ui/Heading"
import { getDb } from "@/lib/db/connection"
import { stmt } from "@/lib/db/statements"
import { showView } from "@/lib/shows/view"
import styles from "../../page.module.scss"
import local from "./page.module.scss"

export const dynamic = "force-dynamic"

type ShowPageProps = { params: Promise<{ id: string }> }

export async function generateMetadata({ params }: ShowPageProps): Promise<Metadata> {
  const view = showView(getDb(), (await params).id)
  return view ? { title: view.name } : {}
}

// One TV show (spec 013 US1): cover, name, seasons and episodes, Play for the next episode to watch
// (the one in progress, else the first unwatched), then the episodes in order.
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
  const meta = [view.seasons > 1 ? t("seasons", { count: view.seasons }) : null, t("episodes", { count: view.episodes.length }), length].filter(Boolean).join(" · ")
  const next = view.next
  const sourceId = next ? (stmt(db, "SELECT source_id FROM concert WHERE id = ?").get(next.concertId) as { source_id: string } | undefined)?.source_id : undefined
  const online = sourceId ? (await getSources()).some((s) => s.id === sourceId && s.online) : false
  return (
    <div className={styles.page}>
      <Breadcrumbs label={t("breadcrumbs")} items={[{ label: t("back"), href: "/documentaries" }, { label: view.name }]} />
      <header className={local.show}>
        <PlaylistCover covers={view.covers} size="hero" className={local.show__cover} />
        <div className={local.show__body}>
          <p className={local.show__kind}>{t("kind")}</p>
          <Heading as="h1" size="h1">
            {view.name}
          </Heading>
          <p className={local.show__meta}>{meta}</p>
          {next && (
            <div className={local.show__play}>
              <PlayButton concertId={next.concertId} available={online} />
              <span className={local.show__next}>{t("next", { episode: `${t("episodeCode", { season: next.season, episode: next.episode })} ${next.name ?? ""}`.trim() })}</span>
            </div>
          )}
        </div>
      </header>
      <ShowEpisodes episodes={view.episodes} nextId={next?.concertId ?? null} bySeason={view.seasons > 1} />
    </div>
  )
}
