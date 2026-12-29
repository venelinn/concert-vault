import type { Metadata } from "next"
import { type BandCard } from "@/components/BandGrid"
import { BandArtworkModal } from "@/components/BandArtworkModal"
import { MemberPhotosModal } from "@/components/MemberPhotosModal"
import { MergeBandModal } from "@/components/MergeBandModal"
import { myListAction } from "@/components/MyListButton"
import { artistArtFor, postersFor } from "@/lib/artwork/repo"
import { findBandBySlug, listBands, type BandSummary } from "@/lib/db/bands"
import { getDb } from "@/lib/db/connection"
import { listIds } from "@/lib/db/watchlist"
import { membersFor } from "@/lib/members/store"
import { EDITING_ENABLED } from "@/lib/edit-mode"
import styles from "./page.module.scss"
import { BandView } from "./view"

export const dynamic = "force-dynamic"

type BandPageProps = { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: BandPageProps): Promise<Metadata> {
  const band = findBandBySlug(getDb(), (await params).slug)
  return band ? { title: band.name } : {}
}

/** Owner actions: "Band images", "Member photos" (bands with members) and "Same artist as…" (picker data: every band as a card, photo else a concert poster). */
const hasMembers = (artistKey: string) => membersFor(getDb(), artistKey).length > 0

function mergeAction(band: BandSummary) {
  const db = getDb()
  const all = listBands(db, "concerts")
  const art = artistArtFor(db, all.map((b) => b.artistKey))
  const fallbacks = postersFor(db, all.map((b) => b.latestConcertId))
  const cards: BandCard[] = all.map((b) => ({ slug: b.slug, name: b.name, artistKey: b.artistKey, concerts: b.concerts, genre: b.genre, image: art.get(b.artistKey)?.photo ?? fallbacks.get(b.latestConcertId) ?? null }))
  const self = cards.find((c) => c.artistKey === band.artistKey)
  return (
    <div className={styles.band__actions}>
      <BandArtworkModal artistKey={band.artistKey} name={band.name} />
      {hasMembers(band.artistKey) && <MemberPhotosModal artistKey={band.artistKey} name={band.name} />}
      {self && <MergeBandModal from={self} bands={cards} />}
    </div>
  )
}

export default async function BandPage({ params }: BandPageProps) {
  return <BandView slug={(await params).slug} actions={EDITING_ENABLED ? mergeAction : undefined} posterAction={myListAction(listIds(getDb()))} />
}
