"use client"

import { ArrowDownUp, ChevronDown, Copy, LayoutGrid, Layers, List, SlidersHorizontal, X } from "lucide-react"
import { useTranslations } from "next-intl"
import { useCatalogGo } from "@/components/CatalogBrowse/use-catalog-go"
import { QUALITY_LABEL_KEYS, SOUND_LABEL_KEYS } from "@/components/CatalogFilters"
import { Button } from "@/components/ui/Button"
import { cx } from "@/lib/cx"
import { activeFilterCount, type CatalogSort, type CatalogState } from "@/lib/search/url-state"
import styles from "./CatalogToolbar.module.scss"

type CatalogToolbarProps = {
  state: CatalogState
  /** Whether the filters (sidebar, or drawer on narrow screens) are showing. */
  filtersOpen: boolean
  onFilters: () => void
  className?: string
  /** Open duplicate groups; the duplicates filter only shows when there are some. */
  duplicates?: number
  /** How many concerts lack the detail in the `missing` filter (shown on its chip). */
  missingCount?: number
}

const SORTS: { value: string; sort: CatalogSort; dir: "asc" | "desc" }[] = [
  { value: "date-desc", sort: "date", dir: "desc" },
  { value: "date-asc", sort: "date", dir: "asc" },
  { value: "added-desc", sort: "added", dir: "desc" },
  { value: "artist-asc", sort: "artist", dir: "asc" },
  { value: "artist-desc", sort: "artist", dir: "desc" },
  { value: "title-asc", sort: "title", dir: "asc" },
]

// Catalog search, sort and filters (FR-014–FR-018, FR-057). All state lives in the URL. Row 1:
// Filters (shows/hides the sidebar), group by band, duplicates … sort, grid/list. Row 2: the active filters, each removable.
export function CatalogToolbar({ state, filtersOpen, onFilters, className, duplicates = 0, missingCount }: CatalogToolbarProps) {
  const t = useTranslations("Catalog")
  const go = useCatalogGo(state)

  const count = activeFilterCount(state)
  // One removable chip per active filter, the top-bar search included.
  const active: { key: string; label: string; remove: Partial<CatalogState> }[] = [
    ...(state.q ? [{ key: "search", label: t("searchValue", { q: state.q }), remove: { q: "" } }] : []),
    ...(state.list ? [{ key: "list", label: t("myListFilter"), remove: { list: false } }] : []),
    ...(state.media ? [{ key: "media", label: t(`media.${state.media}`), remove: { media: null } }] : []),
    ...state.quality.map((q) => ({ key: `q-${q}`, label: t(`quality.${QUALITY_LABEL_KEYS[q]}`), remove: { quality: state.quality.filter((x) => x !== q) } })),
    ...(state.type ? [{ key: "type", label: t(`type.${state.type}`), remove: { type: null } }] : []),
    ...state.sound.map((s) => ({ key: `s-${s}`, label: t(`sound.${SOUND_LABEL_KEYS[s]}`), remove: { sound: state.sound.filter((x) => x !== s) } })),
    ...state.decades.map((d) => ({ key: `d-${d}`, label: t("decadeValue", { decade: d }), remove: { decades: state.decades.filter((x) => x !== d) } })),
    ...state.genres.map((g) => ({ key: `g-${g}`, label: g, remove: { genres: state.genres.filter((x) => x !== g) } })),
    ...(state.missing
      ? [{ key: "missing", label: missingCount !== undefined ? t("missingCount", { label: t(`missing.${state.missing}`), count: missingCount }) : t(`missing.${state.missing}`), remove: { missing: null } }]
      : []),
    ...(state.dups ? [{ key: "dups", label: t(`dups.${state.dups}`), remove: { dups: null } }] : []),
  ]

  return (
    <div className={cx(styles.toolbar, className)} role="search">
      <div className={styles.toolbar__row}>
        <Button
          icon={SlidersHorizontal}
          label={
            <>
              {t("filters")}
              {count > 0 && <span className={styles["toolbar__filters-count"]}>{count}</span>}
            </>
          }
          ariaLabel={count > 0 ? t("filtersActive", { count }) : undefined}
          size="sm"
          variant="ghost"
          aria-expanded={filtersOpen}
          aria-controls="catalog-filters"
          className={styles.toolbar__toggle}
          onClick={onFilters}
        />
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

      {active.length > 0 && (
        <div className={styles.toolbar__row} aria-live="polite">
          <ul className={styles.toolbar__active} aria-label={t("filters")}>
            {active.map((f) => (
              <li key={f.key}>
                <button type="button" className={styles.toolbar__chip} aria-label={t("removeFilter", { label: f.label })} onClick={() => go(f.remove)}>
                  {f.label}
                  <X aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          <Button
            icon={X}
            label={t("clear")}
            size="sm"
            variant="ghost"
            isRounded
            onClick={() => go({ q: "", genres: [], quality: [], sound: [], decades: [], media: null, type: null, dups: null, missing: null, list: false })}
          />
        </div>
      )}
    </div>
  )
}
