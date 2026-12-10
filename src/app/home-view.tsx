import type { ReactNode } from "react"
import { getTranslations } from "next-intl/server"
import { BandTile, type BandCard } from "@/components/BandGrid"
import { ConcertShelf } from "@/components/ConcertShelf"
import { FeaturedCarousel } from "@/components/FeaturedCarousel"
import { HomeHero } from "@/components/HomeHero"
import { Shelf } from "@/components/ui/Shelf"
import { artistArtFor, onlyCached, postersFor, resolveConcertArt } from "@/lib/artwork/repo"
import { listBands } from "@/lib/db/bands"
import { effective, getConcert } from "@/lib/db/concerts"
import { getDb } from "@/lib/db/connection"
import { getSource, isOnline } from "@/lib/db/sources"
import { parseQuality, type CatalogItem } from "@/lib/db/queries"
import { progressMap } from "@/lib/db/progress"
import { qualityBadges } from "@/lib/scan/quality"
import { featuredConcertIds, homeShelves } from "@/lib/shelves/home"
import { concertHref, slugify, stripArtistPrefix } from "@/lib/slug"
import styles from "./home.module.scss"

type HomeViewProps = {
  /** Play button for the featured concert (local app only). */
  play?: (concertId: string, available: boolean) => ReactNode
  /** Corner toggle on shelf posters: My list locally, My picks on the published copy. */
  shelfAction?: (item: CatalogItem) => ReactNode
}

/** Home body, shared by page.tsx and page.publish.tsx. Takes its buttons as props so the published
 *  (static) copy never imports a server action. */
export async function HomeView({ play, shelfAction }: HomeViewProps) {
  const db = getDb()
  const t = await getTranslations("Home")
  const tCommon = await getTranslations("Common")

  const featured = featuredConcertIds(db).flatMap((id) => {
    const c = getConcert(db, id)
    return c ? [c] : []
  })
  const shelves = homeShelves(db)
  // Bars only for concerts in progress (watched ones need no bar).
  const progress = new Map(
    [...progressMap(db)].filter(([, p]) => !p.watched && p.durationSeconds).map(([id, p]) => [id, p.playedSeconds / (p.durationSeconds as number)]),
  )
  const posters = postersFor(db, [...new Set(shelves.flatMap((s) => s.items.map((i) => i.id)))])

  const bands = listBands(db, "concerts").slice(0, 24)
  const bandArt = artistArtFor(db, bands.map((b) => b.artistKey))
  const bandFallbacks = postersFor(db, bands.map((b) => b.latestConcertId))
  const bandCards: BandCard[] = bands.map((b) => ({ ...b, image: bandArt.get(b.artistKey)?.photo ?? bandFallbacks.get(b.latestConcertId) ?? null }))

  // "Featured tonight": a few concerts with good backdrops, one slide each (spec 009 FR-012).
  const slides = await Promise.all(
    featured.map(async (concert, i) => {
      const e = effective(concert)
      const art = resolveConcertArt(db, concert)
      const source = play ? getSource(db, concert.source_id) : undefined
      const online = source ? await isOnline(source.path) : false
      const artistArt = concert.artist_key ? artistArtFor(db, [concert.artist_key]).get(concert.artist_key) : undefined
      const artist = e.artist ?? tCommon("unknownArtist")
      return {
        key: concert.id,
        name: artist,
        node: (
          <HomeHero
            first={i === 0}
            artist={artist}
            artistKey={concert.artist_key}
            show={stripArtistPrefix(concert.title, e.artist) ?? e.venue}
            date={e.date}
            plot={concert.plot}
            badges={qualityBadges(parseQuality(concert.quality))}
            backdrop={onlyCached(art.backdrop)}
            logo={artistArt?.logo ?? null}
            href={concertHref({ id: concert.id, artist: e.artist, title: concert.title, venue: e.venue, date: e.date })}
            bandHref={e.artist ? `/artists/${slugify(e.artist)}` : null}
            play={play?.(concert.id, online && concert.status !== "missing")}
          />
        ),
      }
    }),
  )
  const hero = slides.length > 0 ? <FeaturedCarousel slides={slides} /> : null

  // My list (when not empty) and "Recently added" come first, then the bands shelf.
  const split = shelves.findIndex((s) => s.id === "recent") + 1
  const lead = shelves.slice(0, split)
  const rest = shelves.slice(split)
  const shelf = (s: (typeof shelves)[number]) => (
    <ConcertShelf key={s.id} id={s.id} title={t(`shelves.${s.titleKey}`, s.titleValues)} seeAllHref={s.seeAll} items={s.items} posters={posters} progress={progress} action={shelfAction} intro />
  )

  return (
    <div className={styles.home}>
      {hero}
      <div className={styles.home__shelves}>
        {lead.map(shelf)}
        {bandCards.length > 0 && (
          <Shelf intro id="bands" title={t("shelves.bands")} seeAllHref="/artists" items={bandCards.map((b, i) => ({ key: b.artistKey, node: <BandTile band={b} eager={i < 7} /> }))} />
        )}
        {rest.map(shelf)}
      </div>
    </div>
  )
}
