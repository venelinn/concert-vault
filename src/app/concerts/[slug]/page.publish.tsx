import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { getFormatter, getTranslations } from "next-intl/server"
import { AboutBand } from "@/components/AboutBand"
import { ConcertHero } from "@/components/ConcertHero"
import { ViewTransitionTarget } from "@/components/ViewTransitionTarget"
import { ConcertNotes } from "@/components/ConcertNotes"
import { PickButton, pickTitle } from "@/components/PickButton"
import { MoreFromBand } from "@/components/MoreFromBand"
import { Setlist } from "@/components/Setlist"
import { buildSetlist } from "@/lib/setlist"
import { artistLogo, postersFor, resolveConcertArt } from "@/lib/artwork/repo"
import { effective, listMediaFiles } from "@/lib/db/concerts"
import { getDb } from "@/lib/db/connection"
import { parseQuality } from "@/lib/db/queries"
import { stmt } from "@/lib/db/statements"
import { formatConcertDate } from "@/lib/format-date"
import { qualityBadges } from "@/lib/scan/quality"
import { stripArtistPrefix } from "@/lib/slug"
import { bandFor, cached, canonicalSlug, load, moreFromBand } from "./data"
import styles from "./page.module.scss"

type Props = { params: Promise<{ slug: string }> }

export const dynamicParams = false

export function generateStaticParams() {
  const ids = stmt(getDb(), "SELECT id FROM concert").all() as { id: string }[]
  return ids.flatMap(({ id }) => {
    const loaded = load(id)
    return loaded ? [{ slug: canonicalSlug(loaded.concert) }] : []
  })
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const loaded = load((await params).slug)
  if (!loaded) return {}
  const t = await getTranslations("Common")
  const format = await getFormatter()
  const e = effective(loaded.concert)
  const show = stripArtistPrefix(loaded.concert.title, e.artist) ?? e.venue
  return { title: [e.artist ?? t("unknownArtist"), show, formatConcertDate(format, e.date)].filter(Boolean).join(" · ") }
}

// Published copy of a concert page (FR-059): no file details, source, editing or owner actions.
// Shows the total size and "Add to my picks" (spec 004).
export default async function PublishedConcertPage({ params }: Props) {
  const loaded = load((await params).slug)
  if (!loaded) notFound()
  const { db, concert } = loaded
  const e = effective(concert)
  const { backdrop } = resolveConcertArt(db, concert)
  const band = bandFor(db, concert.artist_key, e.artist)
  const others = moreFromBand(db, concert.id, concert.artist_key)
  const tCommon = await getTranslations("Common")
  return (
    <div className={styles.concert}>
      <ViewTransitionTarget />
      <ConcertHero
        artist={e.artist}
        date={e.date}
        venue={e.venue}
        city={e.city}
        format={concert.format}
        mediaType={concert.media_type}
        durationSeconds={concert.duration_seconds}
        totalBytes={concert.total_bytes}
        sourceName=""
        sourceOnline
        missing={false}
        artistKey={concert.artist_key}
        backdrop={cached(backdrop)}
        backHref="/catalog"
        badges={qualityBadges(parseQuality(concert.quality))}
        title={stripArtistPrefix(concert.title, e.artist)}
        plot={concert.plot}
        logo={cached(artistLogo(db, concert.artist_key))}
        actions={<PickButton concertId={concert.id} title={pickTitle({ artist: e.artist, title: concert.title, venue: e.venue, date: e.date }, tCommon("unknownArtist"))} bytes={concert.total_bytes} />}
      />
      <div className={styles.concert__body}>
        <Setlist setlist={buildSetlist(listMediaFiles(db, concert.id))} />
        <ConcertNotes notes={concert.notes} />
        <MoreFromBand artist={e.artist} concerts={others} posters={postersFor(db, others.map((o) => o.id))} />
        {band && <AboutBand band={band} />}
      </div>
    </div>
  )
}
