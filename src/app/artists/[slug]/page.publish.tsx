import type { Metadata } from "next"
import { findBandBySlug, listBands } from "@/lib/db/bands"
import { getDb } from "@/lib/db/connection"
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

export default async function PublishedBandPage({ params }: Props) {
  return <BandView slug={(await params).slug} />
}
