import { Performers } from "@/components/Performers"
import { parsePerformers } from "@/lib/various"
import { listBands } from "@/lib/db/bands"
import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { getFormatter, getTranslations } from "next-intl/server"
import { AboutBand } from "@/components/AboutBand"
import { ConcertMembers } from "@/components/MembersRow"
import { ConcertHero } from "@/components/ConcertHero"
import { ViewTransitionTarget } from "@/components/ViewTransitionTarget"
import { ConcertNotes } from "@/components/ConcertNotes"
import { PickButton, pickTitle } from "@/components/PickButton"
import { MoreFromBand } from "@/components/MoreFromBand"
import { Setlist } from "@/components/Setlist"
import { buildSetlist, chapterFiles } from "@/lib/setlist"
import { artistLogo, postersFor, resolveConcertArt } from "@/lib/artwork/repo"
import { effective, effectiveTitle, listMediaFiles } from "@/lib/db/concerts"
import { getDb } from "@/lib/db/connection"
import { parseQuality } from "@/lib/db/queries"
import { stmt } from "@/lib/db/statements"
import { formatConcertDate } from "@/lib/format-date"
import { qualityBadges } from "@/lib/scan/quality"
import { stripArtistPrefix } from "@/lib/slug"
import { bandFor, membersRowFor, cached, canonicalSlug, load, moreFromBand } from "./data"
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
  const show = stripArtistPrefix(effectiveTitle(loaded.concert), e.artist) ?? e.venue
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
  const members = membersRowFor(db, concert.artist_key, e.date)
  const others = moreFromBand(db, concert.id, concert.artist_key)
  const tCommon = await getTranslations("Common")
  const tConcert = await getTranslations("Concert")
  const files = listMediaFiles(db, concert.id)
  const setlist = buildSetlist(files)
  // The setlist as chapter files to download ("CHAPTER01=…"), named after the concert, not the owner's files.
  const showTitle = stripArtistPrefix(effectiveTitle(concert), e.artist)
  const year = e.date?.slice(0, 4)
  const downloads = chapterFiles(files, [e.artist, showTitle].filter(Boolean).join(" - ") + (year ? ` (${year})` : ""))
  const performers = parsePerformers(concert.performers)
  const bandSlugs = performers.length ? Object.fromEntries(listBands(db, "name").map((b) => [b.artistKey, b.slug])) : {}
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
        title={stripArtistPrefix(effectiveTitle(concert), e.artist)}
        plot={concert.plot}
        logo={cached(artistLogo(db, concert.artist_key))}
        performers={<Performers names={performers} bandSlugs={bandSlugs} />}
        actions={<PickButton concertId={concert.id} title={pickTitle({ artist: e.artist, title: effectiveTitle(concert), venue: e.venue, date: e.date }, tCommon("unknownArtist"))} bytes={concert.total_bytes} />}
      />
      {/* Same two columns as the local page; the published copy has only the notes on the side. */}
      <div className={styles.concert__body}>
        <div className={styles.concert__main}>
          <div className={styles.concert__card}>
            <Setlist setlist={setlist} downloads={downloads} />
          </div>
          <MoreFromBand artist={e.artist} concerts={others} posters={postersFor(db, others.map((o) => o.id))} />
          {members && (
            <div className={styles.concert__card}>
              <ConcertMembers data={members} />
            </div>
          )}
          {band && (
            <div className={styles.concert__card}>
              <AboutBand band={band} />
            </div>
          )}
        </div>
        {concert.notes.trim() && (
          <aside className={styles.concert__rail} aria-label={tConcert("yourCopy")}>
            <div className={styles.concert__card}>
              <ConcertNotes notes={concert.notes} />
            </div>
          </aside>
        )}
      </div>
    </div>
  )
}
