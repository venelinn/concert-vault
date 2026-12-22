import { IgnoreButton } from "@/components/IgnoreButton"
import { IgnoredNote } from "@/components/IgnoredNote"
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
  // While editing: in a list of concerts missing a detail, Ignore (or Stop ignoring in the ignored ones);
  // a concert whose files are gone gets its own Remove. Both beside My list.
  const gap = EDITING_ENABLED && state.missing && state.missing !== "incomplete" ? state.missing : null
  const rowActions = (i: (typeof page.items)[number]) => {
    if ((i.groupCount ?? 0) > 1) return action(i)
    const name = [i.artist, i.title ?? i.venue].filter(Boolean).join(" – ") || t("missingFiles.unnamed")
    const ignore =
      gap === "band" ? (
        i.artistKey && i.artist ? <IgnoreButton target={{ band: i.artistKey }} name={i.artist} undo={state.ignored} /> : null
      ) : gap ? (
        <IgnoreButton target={{ concertId: i.id, field: gap }} name={name} undo={state.ignored} />
      ) : null
    const remove = EDITING_ENABLED && i.status === "missing" ? <RemoveConcertButton concertId={i.id} inList={{ name }} /> : null
    if (!ignore && !remove) return action(i)
    return (
      <span className={local.catalog__actions}>
        {ignore}
        {action(i)}
        {remove}
      </span>
    )
  }
  const results = state.view === "list" ? <ConcertTable {...resultProps} genres={genres} actions={Object.fromEntries(page.items.map((i) => [i.id, rowActions(i)]))} /> : <PosterGrid {...resultProps} action={rowActions} />

  const missingCount = state.missing ? concertIdsMissing(db, state.missing, { ignored: state.ignored }).length : undefined
  // How many the other list holds: the ignored ones, or (in those) still missing.
  const ignoredCount = gap && !state.ignored ? concertIdsMissing(db, gap, { ignored: true }).length : 0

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
            {state.missing === "files" && !state.ignored && EDITING_ENABLED && <RemoveMissingBar count={missingCount ?? 0} />}
            {gap && (state.ignored || ignoredCount > 0) && (
              <IgnoredNote count={state.ignored ? (missingCount ?? 0) : ignoredCount} showing={state.ignored} href={`/catalog?${serializeCatalogState({ ...state, page: 1, ignored: !state.ignored })}`} />
            )}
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
