import { redirect } from "next/navigation"
import { getTranslations } from "next-intl/server"
import { BandTile, type BandCard } from "@/components/BandGrid"
import { ConcertShelf } from "@/components/ConcertShelf"
import { HomeHero } from "@/components/HomeHero"
import { PlayButton } from "@/components/PlayButton"
import { Shelf } from "@/components/ui/Shelf"
import { artistArtFor, onlyCached, postersFor, resolveConcertArt } from "@/lib/artwork/repo"
import { listBands } from "@/lib/db/bands"
import { effective, getConcert } from "@/lib/db/concerts"
import { getDb } from "@/lib/db/connection"
import { getSource, isOnline } from "@/lib/db/sources"
import { parseQuality, sourceCount } from "@/lib/db/queries"
import { listIdSet } from "@/lib/db/watchlist"
import { progressMap } from "@/lib/db/progress"
import { qualityBadges } from "@/lib/scan/quality"
import { featuredConcertId, homeShelves } from "@/lib/shelves/home"
import { concertHref, slugify, stripArtistPrefix } from "@/lib/slug"
import styles from "./home.module.scss"

export const dynamic = "force-dynamic"

export default async function HomePage() {
  const db = getDb()
  if (sourceCount(db) === 0) redirect("/settings/sources")
  const t = await getTranslations("Home")
  const tCommon = await getTranslations("Common")

  const featuredId = featuredConcertId(db)
  const featured = featuredId ? getConcert(db, featuredId) : undefined
  const shelves = homeShelves(db)
  const myList = listIdSet(db)
  // Bars only for concerts in progress (watched ones need no bar).
  const progress = new Map(
    [...progressMap(db)].filter(([, p]) => !p.watched && p.durationSeconds).map(([id, p]) => [id, p.playedSeconds / (p.durationSeconds as number)]),
  )
  const posters = postersFor(db, [...new Set(shelves.flatMap((s) => s.items.map((i) => i.id)))])

  const bands = listBands(db, "concerts").slice(0, 24)
  const bandArt = artistArtFor(db, bands.map((b) => b.artistKey))
  const bandFallbacks = postersFor(db, bands.map((b) => b.latestConcertId))
  const bandCards: BandCard[] = bands.map((b) => ({ ...b, image: bandArt.get(b.artistKey)?.photo ?? bandFallbacks.get(b.latestConcertId) ?? null }))

  let hero = null
  if (featured) {
    const e = effective(featured)
    const art = resolveConcertArt(db, featured)
    const source = getSource(db, featured.source_id)
    const featuredOnline = source ? await isOnline(source.path) : false
    const artistArt = featured.artist_key ? artistArtFor(db, [featured.artist_key]).get(featured.artist_key) : undefined
    hero = (
      <HomeHero
        artist={e.artist ?? tCommon("unknownArtist")}
        artistKey={featured.artist_key}
        show={stripArtistPrefix(featured.title, e.artist) ?? e.venue}
        date={e.date}
        plot={featured.plot}
        badges={qualityBadges(parseQuality(featured.quality))}
        backdrop={onlyCached(art.backdrop)}
        logo={artistArt?.logo ?? null}
        href={concertHref({ id: featured.id, artist: e.artist, title: featured.title, venue: e.venue, date: e.date })}
        bandHref={e.artist ? `/artists/${slugify(e.artist)}` : null}
        play={<PlayButton concertId={featured.id} available={featuredOnline && featured.status !== "missing"} />}
      />
    )
  }

  // My list (when not empty) and "Recently added" come first, then the bands shelf.
  const split = shelves.findIndex((s) => s.id === "recent") + 1
  const lead = shelves.slice(0, split)
  const rest = shelves.slice(split)
  const shelf = (s: (typeof shelves)[number]) => (
    <ConcertShelf key={s.id} id={s.id} title={t(`shelves.${s.titleKey}`, s.titleValues)} seeAllHref={s.seeAll} items={s.items} posters={posters} myList={myList} progress={progress} />
  )

  return (
    <div className={styles.home}>
      {hero}
      <div className={styles.home__shelves}>
        {lead.map(shelf)}
        {bandCards.length > 0 && (
          <Shelf id="bands" title={t("shelves.bands")} seeAllHref="/artists" items={bandCards.map((b, i) => ({ key: b.artistKey, node: <BandTile band={b} eager={i < 7} /> }))} />
        )}
        {rest.map(shelf)}
      </div>
    </div>
  )
}
