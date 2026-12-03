import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"
import { PickButton, pickTitle } from "@/components/PickButton"
import { findBandBySlug, listBands } from "@/lib/db/bands"
import { getDb } from "@/lib/db/connection"
import { stmt } from "@/lib/db/statements"
import { formatSize } from "@/lib/picks/picks"
import { BandView } from "./view"

// Published copy: the same band page as locally (no editing), one static page per band.
export const dynamicParams = false

export function generateStaticParams() {
  return listBands(getDb()).map((b) => ({ slug: b.slug }))
}

type Props = { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const band = findBandBySlug(getDb(), (await params).slug)
  return band ? { title: band.name } : {}
}

// Friends can pick from a band's concerts too, and see each one's size (spec 004).
export default async function PublishedBandPage({ params }: Props) {
  const db = getDb()
  const tCommon = await getTranslations("Common")
  const bytes = (id: string) => (stmt(db, "SELECT total_bytes FROM concert WHERE id = ?").get(id) as { total_bytes: number } | undefined)?.total_bytes ?? 0
  return (
    <BandView
      slug={(await params).slug}
      posterAction={(item) => <PickButton concertId={item.id} title={pickTitle(item, tCommon("unknownArtist"))} bytes={bytes(item.id)} appearance="compact" />}
      posterMeta={(item) => (bytes(item.id) > 0 ? formatSize(bytes(item.id)) : null)}
    />
  )
}
