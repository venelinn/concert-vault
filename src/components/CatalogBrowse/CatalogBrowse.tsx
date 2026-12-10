"use client"

import { useTranslations } from "next-intl"
import { useState, useSyncExternalStore, type ReactNode } from "react"
import { CatalogFilters } from "@/components/CatalogFilters"
import { CatalogToolbar } from "@/components/CatalogToolbar"
import { Button } from "@/components/ui/Button"
import { Heading } from "@/components/ui/Heading"
import { Modal } from "@/components/ui/Modal"
import type { CatalogFacets } from "@/lib/db/queries"
import { activeFilterCount, type CatalogState } from "@/lib/search/url-state"
import { useCatalogGo } from "./use-catalog-go"
import styles from "./CatalogBrowse.module.scss"

type CatalogBrowseProps = {
  state: CatalogState
  facets: CatalogFacets
  /** Concerts matching the current filters. */
  results: number
  duplicates?: number
  /** How many concerts lack the detail in the `missing` filter (shown on its chip). */
  missingCount?: number
  /** Show the My list filter (local app only). */
  myList?: boolean
  /** Page title and notices, above the toolbar (the sidebar starts level with them). */
  header?: ReactNode
  /** The results and pagination. */
  children: ReactNode
}

// Same breakpoint as `base.$breakpoint-lg`: from here the filters sit in a sidebar left of the
// results; below it there's no room, so the Filters button opens them in a drawer instead.
const SIDEBAR_QUERY = "(min-width: 62rem)"
const subscribeWide = (onChange: () => void) => {
  const query = window.matchMedia(SIDEBAR_QUERY)
  query.addEventListener("change", onChange)
  return () => query.removeEventListener("change", onChange)
}
const CLEARED: Partial<CatalogState> = { genres: [], quality: [], sound: [], decades: [], media: null, type: null, list: false, missing: null, dups: null }

export function CatalogBrowse({ state, facets, results, duplicates = 0, missingCount, myList = false, header, children }: CatalogBrowseProps) {
  const t = useTranslations("Catalog")
  const go = useCatalogGo(state)
  const [sidebar, setSidebar] = useState(true)
  const [drawer, setDrawer] = useState(false)
  // The server renders the wide layout; CSS hides the sidebar on narrow screens until hydration.
  const wide = useSyncExternalStore(subscribeWide, () => window.matchMedia(SIDEBAR_QUERY).matches, () => true)
  const count = activeFilterCount(state)
  const showSidebar = sidebar && wide

  const toggle = () => (wide ? setSidebar((open) => !open) : setDrawer(true))

  return (
    <div className={styles.browse} data-sidebar={showSidebar}>
      {showSidebar && (
        <aside id="catalog-filters" className={styles.browse__sidebar} aria-labelledby="catalog-filters-title">
          <div className={styles.browse__head}>
            <Heading as="h2" size="h5" id="catalog-filters-title">
              {t("filters")}
            </Heading>
            {count > 0 && <Button label={t("clearAll")} size="sm" variant="ghost" onClick={() => go(CLEARED)} />}
          </div>
          <CatalogFilters idPrefix="sidebar" state={state} facets={facets} myList={myList} onChange={go} />
        </aside>
      )}
      <div className={styles.browse__main}>
        {header}
        <CatalogToolbar className={styles.browse__toolbar} state={state} duplicates={duplicates} missingCount={missingCount} filtersOpen={wide ? sidebar : drawer} onFilters={toggle} />
        {children}
      </div>
      {drawer && !wide && (
        <Modal
          id="catalog-filters-drawer"
          open
          onClose={() => setDrawer(false)}
          title={t("filters")}
          variant="sheet-start"
          footer={
            <>
              <Button label={t("clearAll")} variant="ghost" onClick={() => go(CLEARED)} />
              <Button label={t("showResults", { count: results })} variant="primary" onClick={() => setDrawer(false)} />
            </>
          }
        >
          <CatalogFilters idPrefix="drawer" state={state} facets={facets} myList={myList} onChange={go} />
        </Modal>
      )}
    </div>
  )
}
