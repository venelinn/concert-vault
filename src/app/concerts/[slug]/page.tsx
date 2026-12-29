import type { Metadata } from "next"
import { notFound, permanentRedirect } from "next/navigation"
import { getFormatter, getTranslations } from "next-intl/server"
import { formatConcertDate } from "@/lib/format-date"
import { homeListOf } from "@/lib/playlists/view"
import { ConcertExtras } from "@/components/ConcertExtras"
import { ConcertFiles } from "@/components/ConcertFiles"
import { ConcertHero } from "@/components/ConcertHero"
import { ViewTransitionTarget } from "@/components/ViewTransitionTarget"
import { AboutBand } from "@/components/AboutBand"
import { ConcertMembers } from "@/components/MembersRow"
import { ConcertActions } from "@/components/ConcertActions"
import { PlayButton } from "@/components/PlayButton"
import { MyListButton } from "@/components/MyListButton"
import { SaveToPlaylist } from "@/components/SaveToPlaylist"
import { playlistsFor } from "@/lib/db/playlists"
import { concertSongs } from "@/lib/playlists/songs"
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
import { mainVideo } from "@/lib/chapters/tool"
import { buildSetlist } from "@/lib/setlist"
import { artistLogo, postersFor, resolveConcertArt } from "@/lib/artwork/repo"
import { coverSearchQuery, stripArtistPrefix } from "@/lib/slug"
import { getSettings } from "@/lib/db/settings"
import { effective, effectiveTitle, listMediaFiles } from "@/lib/db/concerts"
import { detailOptions, parseQuality } from "@/lib/db/queries"
import { parsePerformers } from "@/lib/various"
import { Performers } from "@/components/Performers"
import { getSource, isOnline } from "@/lib/db/sources"
import { extraName, listExtras } from "@/lib/db/extras"
import { qualityBadges } from "@/lib/scan/quality"
import { bandFor, membersRowFor, cached, canonicalSlug, isReadableSlug, load, moreFromBand } from "./data"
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
  const show = stripArtistPrefix(effectiveTitle(loaded.concert), e.artist) ?? e.venue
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
  // Bare ids (old UUID links, "/concerts/374cb2ea") land on the readable URL. A readable URL from
  // before a rename still opens the concert as it is: redirecting it would rebuild the page after
  // every edit in Details.
  const canonical = canonicalSlug(concert)
  // A concert with no artist, show, venue or year has only its id as a slug: it stays on that URL
  // (redirecting to itself would loop).
  if (!isReadableSlug(slug) && canonical !== decodeURIComponent(slug).toLowerCase()) {
    const back = typeof query.back === "string" ? `?back=${encodeURIComponent(query.back)}` : ""
    permanentRedirect(`/concerts/${canonical}${back}`)
  }
  // Spec 018: a home video's breadcrumb goes to its playlist (its folder's, or "Home videos").
  const home = concert.content_type === "home" ? homeListOf(db, concert.id) : null
  const homeList = home ? { name: home.name ?? (await getTranslations("Playlists"))("homeVideos"), href: `/playlists/${home.id}` } : null
  const e = effective(concert)
  const performers = parsePerformers(concert.performers)
  const files = listMediaFiles(db, concert.id)
  const setlist = buildSetlist(files)
  const extras = listExtras(db, concert.id)
  // Save to playlist (spec 011): the playlists, and each setlist row's song as playlists see it.
  const playlists = playlistsFor(db, concert.id)
  const songs = concertSongs(files)
  const songOf = (e: { title: string; start: number | null }) =>
    songs.find((s) => s.title === e.title && (e.start === null ? s.start === 0 : Math.abs(s.start - e.start) < 0.5))
  // Performers that are bands in the catalog link to their page.
  const bandSlugs = performers.length ? Object.fromEntries(listBands(db, "name").map((b) => [b.artistKey, b.slug])) : {}
  const source = getSource(db, concert.source_id)
  const { backdrop } = resolveConcertArt(db, concert)
  const online = getSettings(db).online_artwork
  const band = bandFor(db, concert.artist_key, e.artist)
  const members = membersRowFor(db, concert.artist_key, e.date)
  const others = moreFromBand(db, concert.id, concert.artist_key)
  const otherPosters = postersFor(db, others.map((o) => o.id))
  const copies = duplicatesOf(db, concert.id).map((m) => ({ id: m.id, artist: m.artist, date: m.date, venue: m.venue, title: `${m.sourceName} · ${m.format}`, artist_key: m.artistKey }))
  const tDup = await getTranslations("Duplicates")
  const tConcert = await getTranslations("Concert")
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
        film={concert.content_type === "film"}
        clip={concert.content_type === "clip"}
        home={concert.content_type === "home"}
        homeList={homeList}
        artistKey={concert.artist_key}
        backdrop={cached(backdrop)}
        backHref={backHref(query.back)}
        badges={qualityBadges(parseQuality(concert.quality))}
        title={stripArtistPrefix(effectiveTitle(concert), e.artist)}
        plot={concert.plot}
        logo={cached(artistLogo(db, concert.artist_key))}
        actions={
          <>
            <PlayButton concertId={concert.id} available={sourceOnline && concert.status !== "missing"} />
            <MyListButton concertId={concert.id} inList={isInList(db, concert.id)} />
            <SaveToPlaylist item={{ concertId: concert.id }} playlists={playlists} />
            <WatchedButton concertId={concert.id} watched={Boolean(getProgress(db, concert.id)?.watched)} />
          </>
        }
        performers={<Performers names={performers} bandSlugs={bandSlugs} />}
        tools={
          EDITING_ENABLED && (
            <ConcertActions
              concertId={concert.id}
              onlineEnabled={online}
              coverQuery={coverSearchQuery(e.artist, concert.title, e.venue, Boolean(concert.venue_override))}
              artist={e.artist ?? ""}
              show={stripArtistPrefix(effectiveTitle(concert), e.artist) ?? e.venue}
              year={e.date?.slice(0, 4)}
              chaptersHref={concert.content_type === null && mainVideo(files) ? `/settings/chapters/${canonical}` : undefined}
            />
          )
        }
      />
      {/* Two columns on wide screens: what you watch (setlist, more, about, files) and what you keep about it
          (details, notes). One column, in that order, on narrower screens. */}
      <div className={styles.concert__body}>
        <div className={styles.concert__main}>
          <div className={styles.concert__card}>
            <Setlist
              setlist={setlist}
              action={(e) => {
                const song = songOf(e)
                return song ? <SaveToPlaylist appearance="row" songTitle={song.title} playlists={playlists} item={{ concertId: concert.id, ...song }} /> : null
              }}
            />
          </div>
          <MoreFromBand id="also-in-collection" title={tDup("alsoIn")} artist={e.artist} concerts={copies} posters={postersFor(db, copies.map((c) => c.id))} />
          <MoreFromBand artist={e.artist} concerts={others} posters={otherPosters} />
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
          {extras.length > 0 && (
            <div className={styles.concert__card}>
              <ConcertExtras extras={extras.map((x) => ({ id: x.id, name: extraName(x.rel_path), seconds: x.duration_seconds }))} available={sourceOnline && concert.status !== "missing"} />
            </div>
          )}
          <div className={styles.concert__card}>
            <ConcertFiles files={listMediaFiles(db, concert.id)} />
          </div>
        </div>
        <aside className={styles.concert__rail} aria-label={tConcert("yourCopy")}>
          {EDITING_ENABLED && concert.status === "missing" && (
            <div className={styles.concert__missing}>
              <RemoveConcertButton concertId={concert.id} />
            </div>
          )}
          {EDITING_ENABLED && (
            <div className={styles.concert__card}>
              <CorrectionsPanel
                concertId={concert.id}
                options={detailOptions(db)}
                performers={performers}
                type={concert.content_type}
                fields={{
                  artist: { scanned: concert.scanned_artist, override: concert.artist_override },
                  date: { scanned: concert.scanned_date, override: concert.date_override },
                  venue: { scanned: concert.scanned_venue, override: concert.venue_override },
                  city: { scanned: concert.scanned_city, override: concert.city_override },
                }}
              />
            </div>
          )}
          <div className={styles.concert__card}>
            {!EDITING_ENABLED && <ConcertNotes notes={concert.notes} />}
            {EDITING_ENABLED && <NotesEditor concertId={concert.id} initial={concert.notes} />}
          </div>
        </aside>
      </div>
    </div>
  )
}
