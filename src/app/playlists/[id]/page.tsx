import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { getTranslations } from "next-intl/server"
import { PlaylistEntries } from "@/components/PlaylistEntries"
import { PlaylistHeader } from "@/components/PlaylistHeader"
import { getDb } from "@/lib/db/connection"
import { HOME_VIDEOS_ID, playlistView } from "@/lib/playlists/view"
import { concertHref } from "@/lib/slug"
import page from "../../page.module.scss"
import styles from "./playlist.module.scss"

export const dynamic = "force-dynamic"

type PlaylistPageProps = { params: Promise<{ id: string }> }

export async function generateMetadata({ params }: PlaylistPageProps): Promise<Metadata> {
  const view = playlistView(getDb(), (await params).id)
  if (!view) return {}
  const t = await getTranslations("Playlists")
  return { title: view.name ?? (view.id === HOME_VIDEOS_ID ? t("homeVideos") : t("title")) }
}

// One playlist (spec 011 US4) or collection (spec 012): header with cover and actions, then its entries in order;
// on a wide screen the header stays in a column on the left, beside the entries.
export default async function PlaylistPage({ params }: PlaylistPageProps) {
  const { id } = await params
  const view = playlistView(getDb(), id)
  if (!view) notFound()
  const t = await getTranslations("Playlists")
  const minutes = Math.round(view.seconds / 60)
  const hours = Math.floor(minutes / 60)
  const length = view.seconds > 0 ? (hours > 0 ? t("lengthHours", { hours, minutes: minutes % 60 }) : t("lengthMinutes", { minutes })) : null
  const meta = [t("count", { count: view.entries.length }), length].filter(Boolean).join(" · ")
  return (
    <div className={`${page.page} ${styles.playlist}`}>
      <PlaylistHeader
        id={view.id}
        name={view.name ?? (view.id === HOME_VIDEOS_ID ? t("homeVideos") : "")}
        description={view.description}
        auto={view.auto}
        meta={meta}
        covers={view.covers}
        backdrop={view.entries.find((e) => e.backdrop)?.backdrop ?? null}
        surprise={view.auto ? view.entries.map((e) => concertHref(e.concert)) : undefined}
        songList={view.category === "song" || view.category === "guest"}
      />
      <PlaylistEntries playlistId={view.id} entries={view.entries} reorder={view.reorder} ordered={view.ordered} />
    </div>
  )
}
