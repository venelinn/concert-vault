import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { getTranslations } from "next-intl/server"
import { AboutBand } from "@/components/AboutBand"
import { BandHero } from "@/components/BandHero"
import { PosterGrid } from "@/components/PosterGrid"
import { Section } from "@/components/ui/Section"
import { artistArtFor, onlyCached, postersFor, resolveConcertArt } from "@/lib/artwork/repo"
import { findBandBySlug } from "@/lib/db/bands"
import { getConcert } from "@/lib/db/concerts"
import { getDb } from "@/lib/db/connection"
import { concertsByArtist } from "@/lib/db/queries"
import { stmt } from "@/lib/db/statements"
import styles from "./page.module.scss"

export const dynamic = "force-dynamic"

type BandPageProps = { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: BandPageProps): Promise<Metadata> {
  const band = findBandBySlug(getDb(), (await params).slug)
  return band ? { title: band.name } : {}
}

export default async function BandPage({ params }: BandPageProps) {
  const db = getDb()
  const band = findBandBySlug(db, (await params).slug)
  if (!band) notFound()
  const t = await getTranslations("Bands")
  const info = stmt(db, "SELECT * FROM artist_lookup WHERE artist_key = ? AND state = 'matched'").get(band.artistKey) as
    | { biography: string | null; bio_source: string | null; genre: string | null; origin_place: string | null; formed_year: number | null; website: string | null }
    | undefined
  const art = artistArtFor(db, [band.artistKey]).get(band.artistKey)
  const latest = getConcert(db, band.latestConcertId)
  const backdrop = art?.backdrop ?? (latest ? onlyCached(resolveConcertArt(db, latest).backdrop) : null)
  const concerts = concertsByArtist(db, band.artistKey)
  const posters = Object.fromEntries(postersFor(db, concerts.map((c) => c.id)))
  const facts = [info?.genre, info?.origin_place, info?.formed_year ? t("formed", { year: info.formed_year }) : null].filter((f): f is string => Boolean(f))

  return (
    <div className={styles.band}>
      <BandHero name={band.name} artistKey={band.artistKey} concerts={band.concerts} facts={facts} backdrop={backdrop} logo={art?.logo ?? null} />
      <div className={styles.band__body}>
        <Section id="band-concerts" title={t("concertsTitle", { count: concerts.length })}>
          <PosterGrid items={concerts} posters={posters} offlineSourceIds={[]} caption="show" />
        </Section>
        {info && (info.biography || info.genre) && (
          <AboutBand
            band={{
              name: band.name,
              biography: info.biography,
              bioSource: info.bio_source,
              genre: info.genre,
              origin: info.origin_place,
              formedYear: info.formed_year,
              website: info.website,
              photo: art?.photo ?? null,
            }}
          />
        )}
      </div>
    </div>
  )
}
