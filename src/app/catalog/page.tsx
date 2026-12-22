import { IgnoreBandButton } from "@/components/IgnoreBandButton"
import { RemoveConcertButton } from "@/components/RemoveConcertButton"
import { RemoveMissingBar } from "@/components/RemoveMissingBar"
import { EDITING_ENABLED } from "@/lib/edit-mode"
import { concertIdsMissing } from "@/lib/stats/library"
import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { getTranslations } from "next-intl/server"
import { ListPlus, SearchX } from "lucide-react"
import { getSources } from "@/actions/sources"
import { CatalogHeader } from "@/components/CatalogHeader"
import { CatalogBrowse } from "@/components/CatalogBrowse"
import { OfflineBanner } from "@/components/OfflineBanner"
import { myListAction } from "@/components/MyListButton"
import { Pagination } from "@/components/Pagination"
import { ConcertTable } from "@/components/ConcertTable"
import { PosterGrid } from "@/components/PosterGrid"
import { SyncPanel } from "@/components/SyncPanel"
import { EmptyState } from "@/components/ui/EmptyState"
import { artistArtFor, postersFor } from "@/lib/artwork/repo"
import { getDb } from "@/lib/db/connection"
import { bestResolutionByArtist, catalogQuery, genresFor } from "@/lib/db/queries"
import { listIds } from "@/lib/db/watchlist"
import { openDuplicateCounts, openGroupCount } from "@/lib/duplicates/queries"
import { getLatestSyncStatus } from "@/lib/scan/runner"
import { parseCatalogState, serializeCatalogState } from "@/lib/search/url-state"
import styles from "../page.module.scss"
import local from "./page.module.scss"

export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Catalog")
  return { title: t("title") }
}

type CatalogPageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default async function CatalogPage({ searchParams }: CatalogPageProps) {
  const state = parseCatalogState(await searchParams)
  const sources = await getSources()
  if (sources.length === 0) redirect("/settings/sources")

  const db = getDb()
  const page = catalogQuery(db, state, state.view === "list" ? 100 : 60)
  const posters = Object.fromEntries(postersFor(db, page.items.map((i) => i.id)))
  // A band group card shows the band's photo; each concert inside keeps its own cover.
  const groups = page.items.filter((i) => (i.groupCount ?? 0) > 1 && i.artistKey)
  const bandArt = artistArtFor(db, groups.map((i) => i.artistKey as string))
  // …and its corner label shows the band's best picture quality.
  const best = bestResolutionByArtist(db, groups.map((i) => i.artistKey as string))
  for (const g of groups) {
    const photo = bandArt.get(g.artistKey as string)?.photo
    if (photo) posters[g.id] = photo
    const resolution = best.get(g.artistKey as string)
    if (resolution) g.quality = { ...(g.quality ?? ({} as NonNullable<typeof g.quality>)), resolution }
  }
  const offline = sources.filter((s) => !s.online)
  const status = getLatestSyncStatus(db)
  const t = await getTranslations("Catalog")
  const query = serializeCatalogState({ ...state, page: page.page })
  const hrefFor = (p: number) => {
    const q = serializeCatalogState({ ...state, page: p })
    return q ? `/catalog?${q}` : "/catalog"
  }

  const resultProps = { items: page.items, posters, offlineSourceIds: offline.map((s) => s.id), backQuery: query, duplicateCounts: Object.fromEntries(openDuplicateCounts(db)) }
  const action = myListAction(listIds(db))
  const genres = genresFor(db, [...new Set(page.items.map((i) => i.artistKey).filter((k): k is string => k !== null))])
  // A missing concert gets its own Remove beside My list; in the list of missing band info, Ignore (only while editing).
  const rowActions = (i: (typeof page.items)[number]) =>
    EDITING_ENABLED && state.missing === "band" && i.artistKey && i.artist && !((i.groupCount ?? 0) > 1) ? (
      <span className={local.catalog__actions}>
        <IgnoreBandButton artistKey={i.artistKey} name={i.artist} />
        {action(i)}
      </span>
    ) : EDITING_ENABLED && i.status === "missing" && !((i.groupCount ?? 0) > 1) ? (
      <span className={local.catalog__actions}>
        {action(i)}
        <RemoveConcertButton concertId={i.id} inList={{ name: [i.artist, i.title ?? i.venue].filter(Boolean).join(" – ") || t("missingFiles.unnamed") }} />
      </span>
    ) : (
      action(i)
    )
  const results = state.view === "list" ? <ConcertTable {...resultProps} genres={genres} actions={Object.fromEntries(page.items.map((i) => [i.id, rowActions(i)]))} /> : <PosterGrid {...resultProps} action={rowActions} />

  const missingCount = state.missing ? concertIdsMissing(db, state.missing).length : undefined

  return (
    <div className={styles.page}>
      <CatalogBrowse
        state={state}
        facets={page}
        results={page.concerts}
        duplicates={openGroupCount(db)}
        missingCount={missingCount}
        myList
        header={
          <>
            <CatalogHeader total={page.concerts} />
            <OfflineBanner names={offline.map((s) => s.name)} />
            {state.missing === "files" && EDITING_ENABLED && <RemoveMissingBar count={missingCount ?? 0} />}
            {status?.state === "running" && <SyncPanel initial={status} />}
          </>
        }
      >
        {page.total === 0 ? (
          state.list && !state.q ? (
            <EmptyState icon={ListPlus} title={t("myListEmpty")} description={t("myListEmptyDescription")} action={{ label: t("browseAll"), href: "/catalog" }} bordered />
          ) : (
            <EmptyState icon={SearchX} title={t("noMatches")} description={t("noMatchesDescription")} action={{ label: t("clear"), href: "/catalog" }} bordered />
          )
        ) : (
          results
        )}
        <Pagination page={page.page} pageCount={page.pageCount} hrefFor={hrefFor} />
      </CatalogBrowse>
    </div>
  )
}
