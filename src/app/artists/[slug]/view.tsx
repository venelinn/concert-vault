// Band page body (FR-056), shared by page.tsx and page.publish.tsx.

import type { ReactNode } from "react"
import { notFound } from "next/navigation"
import { getTranslations } from "next-intl/server"
import { AboutBand } from "@/components/AboutBand"
import { BandHero } from "@/components/BandHero"
import { BandMembers } from "@/components/MembersRow"
import { PosterGrid } from "@/components/PosterGrid"
import { Section } from "@/components/ui/Section"
import { artistArtFor, onlyCached, postersFor, resolveConcertArt } from "@/lib/artwork/repo"
import { findBandBySlug, type BandSummary } from "@/lib/db/bands"
import { getConcert } from "@/lib/db/concerts"
import { getDb } from "@/lib/db/connection"
import { concertsByArtist, eventsWithPerformer, type CatalogItem } from "@/lib/db/queries"
import { stmt } from "@/lib/db/statements"
import { membersFor } from "@/lib/members/store"
import { bandPageMembers } from "@/lib/members/view"
import styles from "./page.module.scss"

/** The band page body, shared by the local page and the published copy (page.publish.tsx). */
type BandViewProps = {
  slug: string
  actions?: (band: BandSummary) => ReactNode
  posterAction?: (item: CatalogItem) => ReactNode
  /** Caption detail on each concert card in place of the source (the published copy shows the size). */
  posterMeta?: (item: CatalogItem) => string | null
}

export async function BandView({ slug, actions, posterAction, posterMeta }: BandViewProps) {
  const db = getDb()
  const band = findBandBySlug(db, slug)
  if (!band) notFound()
  const t = await getTranslations("Bands")
  const info = stmt(db, "SELECT * FROM artist_lookup WHERE artist_key = ? AND state = 'matched'").get(band.artistKey) as
    | { biography: string | null; bio_source: string | null; genre: string | null; origin_place: string | null; formed_year: number | null; website: string | null }
    | undefined
  const art = artistArtFor(db, [band.artistKey]).get(band.artistKey)
  const latest = getConcert(db, band.latestConcertId)
  const backdrop = art?.backdrop ?? (latest ? onlyCached(resolveConcertArt(db, latest).backdrop) : null)
  const concerts = concertsByArtist(db, band.artistKey)
  const events = eventsWithPerformer(db, band.artistKey)
  const posters = Object.fromEntries(postersFor(db, [...concerts, ...events].map((c) => c.id)))
  const members = bandPageMembers(membersFor(db, band.artistKey))
  const facts = [info?.genre, info?.origin_place, info?.formed_year ? t("formed", { year: info.formed_year }) : null].filter((f): f is string => Boolean(f))

  return (
    <div className={styles.band}>
      <BandHero name={band.name} artistKey={band.artistKey} concerts={band.concerts} facts={facts} backdrop={backdrop} logo={art?.logo ?? null} actions={actions?.(band)} />
      <div className={styles.band__body}>
        <Section id="band-concerts" title={t("concertsTitle", { count: concerts.length })}>
          <PosterGrid items={concerts} posters={posters} offlineSourceIds={[]} caption="show" action={posterAction} meta={posterMeta} />
        </Section>
        {events.length > 0 && (
          <Section id="band-events" title={t("appearsIn", { count: events.length })}>
            <PosterGrid items={events} posters={posters} offlineSourceIds={[]} caption="show" action={posterAction} meta={posterMeta} />
          </Section>
        )}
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
        {members && (
          <div className={styles.band__members}>
            <BandMembers data={members} />
          </div>
        )}
      </div>
    </div>
  )
}
