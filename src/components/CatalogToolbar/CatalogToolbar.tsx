"use client"

import { ArrowDownUp, ChevronDown, Copy, LayoutGrid, Layers, List, ListChecks, Search, X } from "lucide-react"
import { usePathname, useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useEffect, useState, useTransition } from "react"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Field"
import { serializeCatalogState, type CatalogSort, type CatalogState } from "@/lib/search/url-state"
import styles from "./CatalogToolbar.module.scss"

type CatalogToolbarProps = {
  state: CatalogState
  genres: { genre: string; count: number }[]
  /** Open duplicate groups; the duplicates filter only shows when there are some. */
  duplicates?: number
  /** Show the My list filter (local app only; the published copy has no list). */
  myList?: boolean
}

const SORTS: { value: string; sort: CatalogSort; dir: "asc" | "desc" }[] = [
  { value: "date-desc", sort: "date", dir: "desc" },
  { value: "date-asc", sort: "date", dir: "asc" },
  { value: "added-desc", sort: "added", dir: "desc" },
  { value: "artist-asc", sort: "artist", dir: "asc" },
  { value: "artist-desc", sort: "artist", dir: "desc" },
  { value: "title-asc", sort: "title", dir: "asc" },
]

// Catalog search, sort and filters (FR-014–FR-018, FR-057). All state lives in the URL. Row 1: search,
// sort, duplicates, group/view. Row 2: genre chips and active filters. (The media filter still works
// from a URL, but has no control: the owner doesn't need it.)
export function CatalogToolbar({ state, genres, duplicates = 0, myList = false }: CatalogToolbarProps) {
  const t = useTranslations("Catalog")
  const router = useRouter()
  const pathname = usePathname()
  const [q, setQ] = useState(state.q)
  const [, startTransition] = useTransition()

  const go = (next: Partial<CatalogState>) => {
    const query = serializeCatalogState({ ...state, ...next, page: 1 })
    startTransition(() => router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false }))
  }

  // Debounced search-as-you-type.
  useEffect(() => {
    if (q === state.q) return
    const timer = setTimeout(() => go({ q }), 250)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  const filtered = Boolean(state.q || state.genre || state.media || state.dups || state.missing || state.list)

  return (
    <div className={styles.toolbar} role="search">
      <div className={styles.toolbar__row}>
        <div className={styles.toolbar__search}>
          <Search className={styles.toolbar__icon} aria-hidden="true" />
          <Input
            id="catalog-search"
            type="search"
            aria-label={t("searchLabel")}
            placeholder={t("searchPlaceholder")}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            autoComplete="off"
            enterKeyHint="search"
            full
          />
        </div>
        <label className={styles.toolbar__select}>
          <ArrowDownUp className={styles["toolbar__select-icon"]} aria-hidden="true" />
          <span className={styles["toolbar__select-label"]}>{t("sortLabel")}</span>
          <select
            id="catalog-sort"
            value={`${state.sort}-${state.dir}`}
            onChange={(e) => {
              const pick = SORTS.find((s) => s.value === e.target.value)
              if (pick) go({ sort: pick.sort, dir: pick.dir })
            }}
          >
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {t(`sort.${s.value}`)}
              </option>
            ))}
          </select>
          <ChevronDown className={styles["toolbar__select-chevron"]} aria-hidden="true" />
        </label>
        {(duplicates > 0 || state.dups) && (
          <label className={styles.toolbar__select}>
            <Copy className={styles["toolbar__select-icon"]} aria-hidden="true" />
            <span className={styles["toolbar__select-label"]}>{t("dupsLabel")}</span>
            <select id="catalog-dups" value={state.dups ?? ""} onChange={(e) => go({ dups: (e.target.value || null) as CatalogState["dups"] })}>
              <option value="">{t("dups.all")}</option>
              <option value="only">{t("dups.only")}</option>
              <option value="preferred">{t("dups.preferred")}</option>
            </select>
            <ChevronDown className={styles["toolbar__select-chevron"]} aria-hidden="true" />
          </label>
        )}
        <div className={styles.toolbar__view}>
          {myList && (
            <Button
              icon={ListChecks}
              label={t("myListFilter")}
              size="sm"
              variant="ghost"
              aria-pressed={state.list}
              className={styles.toolbar__toggle}
              onClick={() => go({ list: !state.list })}
            />
          )}
          <Button
            icon={Layers}
            label={t("groupByBand")}
            size="sm"
            variant="ghost"
            aria-pressed={state.group && !state.list}
            // My list holds individual concerts, so grouping doesn't apply there.
            disabled={state.list}
            className={styles.toolbar__toggle}
            onClick={() => go({ group: !state.group })}
          />
          <div className={styles.toolbar__segment} role="group" aria-label={t("viewLabel")}>
            {(["grid", "list"] as const).map((v) => (
              <Button
                key={v}
                icon={v === "grid" ? LayoutGrid : List}
                ariaLabel={t(`view.${v}`)}
                size="sm"
                variant="ghost"
                aria-pressed={state.view === v}
                className={styles.toolbar__segmentButton}
                onClick={() => go({ view: v })}
              />
            ))}
          </div>
        </div>
      </div>

      <div className={styles.toolbar__row}>
        {genres.length > 0 && (
          // Genres as chips in one row that scrolls sideways and snaps (scroll-carousel playground).
          <div className={styles.toolbar__chips} role="group" aria-label={t("genreLabel")}>
            <button type="button" className={styles.toolbar__chip} aria-pressed={!state.genre} onClick={() => go({ genre: null })}>
              {t("allGenres")}
            </button>
            {genres.map((g) => (
              <button
                key={g.genre}
                type="button"
                className={styles.toolbar__chip}
                aria-pressed={state.genre?.toLowerCase() === g.genre.toLowerCase()}
                onClick={() => go({ genre: state.genre?.toLowerCase() === g.genre.toLowerCase() ? null : g.genre })}
              >
                {g.genre}
                <span className={styles["toolbar__chip-count"]}>{g.count}</span>
              </button>
            ))}
          </div>
        )}
        <div className={styles.toolbar__status} aria-live="polite">
          {state.missing && (
            <Button
              icon={X}
              label={t(`missing.${state.missing}`)}
              ariaLabel={t("missingClear", { label: t(`missing.${state.missing}`) })}
              size="sm"
              variant="secondary"
              isRounded
              onClick={() => go({ missing: null })}
            />
          )}
          {filtered && (
            <Button
              icon={X}
              label={t("clear")}
              size="sm"
              variant="ghost"
              isRounded
              onClick={() => {
                setQ("")
                go({ q: "", genre: null, media: null, dups: null, missing: null, list: false })
              }}
            />
          )}
        </div>
      </div>
    </div>
  )
}
