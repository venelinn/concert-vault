"use client"

import { SearchX } from "lucide-react"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"
import { CatalogHeader } from "@/components/CatalogHeader"
import { CatalogToolbar } from "@/components/CatalogToolbar"
import { Pagination } from "@/components/Pagination"
import { ConcertTable } from "@/components/ConcertTable"
import { PickButton, pickTitle } from "@/components/PickButton"
import { PosterGrid } from "@/components/PosterGrid"
import { EmptyState } from "@/components/ui/EmptyState"
import type { PosterArtwork } from "@/components/ui/Poster"
import { queryPublished, type PublishedItem } from "@/lib/publish/catalog"
import { parseCatalogState, serializeCatalogState } from "@/lib/search/url-state"

type PublishedCatalogProps = {
  items: PublishedItem[]
  posters: Record<string, PosterArtwork>
  /** Band photos by artist key, shown on stacked band cards. */
  bandPhotos: Record<string, PosterArtwork>
  genres: { genre: string; count: number }[]
}

// The catalog of the published read-only copy (FR-061): same URL state, toolbar and grid as the
// local app, but search / sort / filter / grouping run in the browser over the snapshot.
export function PublishedCatalog({ items, posters, bandPhotos, genres }: PublishedCatalogProps) {
  const t = useTranslations("Catalog")
  const tCommon = useTranslations("Common")
  const pick = (item: PublishedItem) => <PickButton concertId={item.id} title={pickTitle(item, tCommon("unknownArtist"))} bytes={item.totalBytes} appearance="compact" />
  const params = useSearchParams()
  const state = parseCatalogState(Object.fromEntries(params.entries()))
  const page = queryPublished(items, state, state.view === "list" ? 100 : 60)
  const shown: Record<string, PosterArtwork> = {}
  for (const item of page.items) {
    const photo = (item.groupCount ?? 0) > 1 && item.artistKey ? bandPhotos[item.artistKey] : undefined
    const art = photo ?? posters[item.id]
    if (art) shown[item.id] = art
  }
  const hrefFor = (p: number) => {
    const q = serializeCatalogState({ ...state, page: p })
    return q ? `/catalog?${q}` : "/catalog"
  }

  return (
    <>
      <CatalogHeader total={page.concerts} />
      <CatalogToolbar state={state} genres={genres} />
      {page.total === 0 ? (
        <EmptyState icon={SearchX} title={t("noMatches")} description={t("noMatchesDescription")} action={{ label: t("clear"), href: "/catalog" }} bordered />
      ) : (
        state.view === "list" ? (
          <ConcertTable items={page.items} posters={shown} offlineSourceIds={[]} backQuery={serializeCatalogState({ ...state, page: page.page })} />
        ) : (
          <PosterGrid items={page.items} posters={shown} offlineSourceIds={[]} action={pick} backQuery={serializeCatalogState({ ...state, page: page.page })} />
        )
      )}
      <Pagination page={page.page} pageCount={page.pageCount} hrefFor={hrefFor} />
    </>
  )
}
