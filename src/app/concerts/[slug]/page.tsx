import type { Metadata } from "next"
import { notFound, permanentRedirect } from "next/navigation"
import { getFormatter, getTranslations } from "next-intl/server"
import { formatConcertDate } from "@/lib/format-date"
import { ConcertFiles } from "@/components/ConcertFiles"
import { ConcertHero } from "@/components/ConcertHero"
import { ViewTransitionTarget } from "@/components/ViewTransitionTarget"
import { AboutBand } from "@/components/AboutBand"
import { ConcertActions } from "@/components/ConcertActions"
import { PlayButton } from "@/components/PlayButton"
import { MyListButton } from "@/components/MyListButton"
import { WatchedButton } from "@/components/WatchedButton"
import { getProgress } from "@/lib/db/progress"
import { isInList } from "@/lib/db/watchlist"
import { CorrectionsPanel } from "@/components/CorrectionsPanel"
import { ConcertNotes } from "@/components/ConcertNotes"
import { NotesEditor } from "@/components/NotesEditor"
import { EDITING_ENABLED } from "@/lib/edit-mode"
import { duplicatesOf } from "@/lib/duplicates/queries"
import { listBands } from "@/lib/db/bands"
import { RemoveConcertButton } from "@/components/RemoveConcertButton"
import { MoreFromBand } from "@/components/MoreFromBand"
import { Setlist } from "@/components/Setlist"
import { buildSetlist } from "@/lib/setlist"
import { artistLogo, postersFor, resolveConcertArt } from "@/lib/artwork/repo"
import { stripArtistPrefix } from "@/lib/slug"
import { getSettings } from "@/lib/db/settings"
import { effective, listMediaFiles } from "@/lib/db/concerts"
import { parseQuality } from "@/lib/db/queries"
import { getSource, isOnline } from "@/lib/db/sources"
import { qualityBadges } from "@/lib/scan/quality"
import { bandFor, cached, canonicalSlug, load, moreFromBand } from "./data"
import styles from "./page.module.scss"

export const dynamic = "force-dynamic"

type ConcertPageProps = {
  params: Promise<{ slug: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export async function generateMetadata({ params }: ConcertPageProps): Promise<Metadata> {
  const loaded = load((await params).slug)
  if (!loaded) return {}
  const t = await getTranslations("Common")
  const format = await getFormatter()
  const e = effective(loaded.concert)
  const show = stripArtistPrefix(loaded.concert.title, e.artist) ?? e.venue
  return { title: [e.artist ?? t("unknownArtist"), show, formatConcertDate(format, e.date)].filter(Boolean).join(" · ") }
}

/** Only a plain query string from our own catalog is accepted as the way back. */
function backHref(back: string | string[] | undefined): string {
  const value = typeof back === "string" ? back : ""
  return /^[\w=&%.+\-]*$/.test(value) && value ? `/catalog?${value}` : "/catalog"
}

export default async function ConcertPage({ params, searchParams }: ConcertPageProps) {
  const { slug } = await params
  const query = await searchParams
  const loaded = load(slug)
  if (!loaded) notFound()
  const { db, concert } = loaded
  // Old UUID links and renamed concerts land on the current readable URL.
  const canonical = canonicalSlug(concert)
  if (decodeURIComponent(slug) !== canonical) {
    const back = typeof query.back === "string" ? `?back=${encodeURIComponent(query.back)}` : ""
    permanentRedirect(`/concerts/${canonical}${back}`)
  }
  const e = effective(concert)
  const source = getSource(db, concert.source_id)
  const { backdrop } = resolveConcertArt(db, concert)
  const online = getSettings(db).online_artwork
  const band = bandFor(db, concert.artist_key, e.artist)
  const others = moreFromBand(db, concert.id, concert.artist_key)
  const otherPosters = postersFor(db, others.map((o) => o.id))
  const copies = duplicatesOf(db, concert.id).map((m) => ({ id: m.id, artist: m.artist, date: m.date, venue: m.venue, title: `${m.sourceName} · ${m.format}`, artist_key: m.artistKey }))
  const tDup = await getTranslations("Duplicates")
  const sourceOnline = source ? await isOnline(source.path) : false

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
        sourceName={source?.name ?? ""}
        sourceOnline={sourceOnline}
        missing={concert.status === "missing"}
        artistKey={concert.artist_key}
        backdrop={cached(backdrop)}
        backHref={backHref(query.back)}
        badges={qualityBadges(parseQuality(concert.quality))}
        title={stripArtistPrefix(concert.title, e.artist)}
        plot={concert.plot}
        logo={cached(artistLogo(db, concert.artist_key))}
        actions={
          <>
            <PlayButton concertId={concert.id} available={sourceOnline && concert.status !== "missing"} />
            <MyListButton concertId={concert.id} inList={isInList(db, concert.id)} />
            <WatchedButton concertId={concert.id} watched={Boolean(getProgress(db, concert.id)?.watched)} />
            {EDITING_ENABLED && (
              <ConcertActions
                concertId={concert.id}
                onlineEnabled={online}
                coverQuery={[e.artist, stripArtistPrefix(concert.title, e.artist) ?? e.venue].filter(Boolean).join(" ")}
                artist={e.artist ?? ""}
              />
            )}
          </>
        }
      />
      <div className={styles.concert__body}>
        {EDITING_ENABLED && concert.status === "missing" && (
          <div className={styles.concert__missing}>
            <RemoveConcertButton concertId={concert.id} />
          </div>
        )}
        <Setlist setlist={buildSetlist(listMediaFiles(db, concert.id))} />
        {!EDITING_ENABLED && <ConcertNotes notes={concert.notes} />}
        {EDITING_ENABLED && <NotesEditor concertId={concert.id} initial={concert.notes} />}
        {EDITING_ENABLED && <CorrectionsPanel
          concertId={concert.id}
          bandNames={listBands(db, "name").map((b) => b.name)}
          fields={{
            artist: { scanned: concert.scanned_artist, override: concert.artist_override },
            date: { scanned: concert.scanned_date, override: concert.date_override },
            venue: { scanned: concert.scanned_venue, override: concert.venue_override },
            city: { scanned: concert.scanned_city, override: concert.city_override },
          }}
        />}
        <MoreFromBand id="also-in-collection" title={tDup("alsoIn")} artist={e.artist} concerts={copies} posters={postersFor(db, copies.map((c) => c.id))} />
        <MoreFromBand artist={e.artist} concerts={others} posters={otherPosters} />
        {band && <AboutBand band={band} />}
        <ConcertFiles files={listMediaFiles(db, concert.id)} />
      </div>
    </div>
  )
}
