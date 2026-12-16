import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { getFormatter, getTranslations } from "next-intl/server"
import { ChaptersWorkspace } from "@/components/ChaptersWorkspace"
import { Breadcrumbs } from "@/components/ui/Breadcrumbs"
import { Heading } from "@/components/ui/Heading"
import { chapterVideos, mainVideo } from "@/lib/chapters/tool"
import { effective, effectiveTitle, listMediaFiles } from "@/lib/db/concerts"
import { EDITING_ENABLED } from "@/lib/edit-mode"
import { formatConcertDate } from "@/lib/format-date"
import { stripArtistPrefix } from "@/lib/slug"
import { canonicalSlug, load } from "../../../concerts/[slug]/data"
import settings from "../../settings.module.scss"
import styles from "./page.module.scss"

export const dynamic = "force-dynamic"

type ChaptersPageProps = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Chapters")
  return { title: t("title") }
}

// Settings → Chapters → one concert: the concert-chapters app, framed (editing only), beside the
// Settings menu (which shrinks to icons on a laptop-sized window to leave it room). Drafting is
// heavy, so it starts from a button: the one on this page, or "Fix chapters" in the list (?start=1).
// A concert on several discs has a video per disc: ?part=2 is the second one in name order, and with
// no part named the longest video is shown (the one the list and the concert page mean).
export default async function ChaptersPage({ params, searchParams }: ChaptersPageProps) {
  if (!EDITING_ENABLED) notFound()
  const loaded = load((await params).slug)
  if (!loaded) notFound()
  const { db, concert } = loaded
  const t = await getTranslations("Chapters")
  const tConcert = await getTranslations("Concert")
  const tCommon = await getTranslations("Common")
  const tNav = await getTranslations("SettingsNav")
  const format = await getFormatter()
  const e = effective(concert)
  const artist = e.artist ?? tCommon("unknownArtist")
  const show = [stripArtistPrefix(effectiveTitle(concert), e.artist) ?? e.venue, formatConcertDate(format, e.date)].filter(Boolean).join(" · ")
  const concertHref = `/concerts/${canonicalSlug(concert)}`
  const query = await searchParams
  const files = listMediaFiles(db, concert.id)
  const videos = chapterVideos(files)
  const asked = typeof query.part === "string" && /^\d+$/.test(query.part) ? videos[Number(query.part) - 1] : undefined
  const video = asked ?? mainVideo(files) ?? undefined
  // Shown as the file's name without its folder or ending ("… - DVD2").
  const parts = videos.map((relPath) => ({ video: relPath, name: (relPath.split("/").pop() ?? relPath).replace(/\.[^.]+$/, "") }))

  return (
    <div className={settings.settings__page}>
      <header className={styles.chapters__header}>
        <Breadcrumbs
          label={tConcert("breadcrumb")}
          items={[{ label: tNav("item.chapters"), href: "/settings/chapters" }, { label: artist, href: concertHref }, { label: t("title") }]}
        />
        <Heading as="h1" size="h2">
          {t("heading", { artist })}
        </Heading>
        {show && <p className={styles.chapters__show}>{show}</p>}
      </header>
      <ChaptersWorkspace key={video} concertId={concert.id} video={video} parts={parts} backHref={query.from === "list" ? "/settings/chapters" : concertHref} frameTitle={t("frameTitle", { artist })} autoStart={query.start === "1"} />
    </div>
  )
}
