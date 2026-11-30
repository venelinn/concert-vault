"use client"

import { LayoutGrid, Layers, List, Search, X } from "lucide-react"
import { usePathname, useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useEffect, useState, useTransition } from "react"
import { Button } from "@/components/ui/Button"
import { Input, Select } from "@/components/ui/Field"
import { serializeCatalogState, type CatalogSort, type CatalogState } from "@/lib/search/url-state"
import styles from "./CatalogToolbar.module.scss"

type CatalogToolbarProps = {
  state: CatalogState
  genres: { genre: string; count: number }[]
  /** Open duplicate groups; the duplicates filter only shows when there are some. */
  duplicates?: number
}

const SORTS: { value: string; sort: CatalogSort; dir: "asc" | "desc" }[] = [
  { value: "date-desc", sort: "date", dir: "desc" },
  { value: "date-asc", sort: "date", dir: "asc" },
  { value: "added-desc", sort: "added", dir: "desc" },
  { value: "artist-asc", sort: "artist", dir: "asc" },
  { value: "artist-desc", sort: "artist", dir: "desc" },
  { value: "title-asc", sort: "title", dir: "asc" },
]

// Catalog search, sort and filters (FR-014–FR-018, FR-057). All state lives in the URL.
export function CatalogToolbar({ state, genres, duplicates = 0 }: CatalogToolbarProps) {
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

  const filtered = Boolean(state.q || state.genre || state.media || state.dups || state.missing)

  return (
    <div className={styles.toolbar} role="search">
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
      <div className={styles.toolbar__controls}>
        <Select
          id="catalog-sort"
          aria-label={t("sortLabel")}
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
        </Select>
        {genres.length > 0 && (
          <Select id="catalog-genre" aria-label={t("genreLabel")} value={state.genre ?? ""} onChange={(e) => go({ genre: e.target.value || null })}>
            <option value="">{t("allGenres")}</option>
            {genres.map((g) => (
              <option key={g.genre} value={g.genre}>
                {t("genreOption", { genre: g.genre, count: g.count })}
              </option>
            ))}
          </Select>
        )}
        {(duplicates > 0 || state.dups) && (
          <Select id="catalog-dups" aria-label={t("dupsLabel")} value={state.dups ?? ""} onChange={(e) => go({ dups: (e.target.value || null) as CatalogState["dups"] })}>
            <option value="">{t("dups.all")}</option>
            <option value="only">{t("dups.only")}</option>
            <option value="preferred">{t("dups.preferred")}</option>
          </Select>
        )}
        <Button
          icon={Layers}
          label={t("groupByBand")}
          size="sm"
          variant="ghost"
          aria-pressed={state.group}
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
        <div className={styles.toolbar__segment} role="group" aria-label={t("mediaLabel")}>
          {([null, "video", "audio"] as const).map((m) => (
            <Button
              key={m ?? "all"}
              label={t(`media.${m ?? "all"}`)}
              size="sm"
              variant="ghost"
              aria-pressed={state.media === m}
              className={styles.toolbar__segmentButton}
              onClick={() => go({ media: m })}
            />
          ))}
        </div>
      </div>
      <div className={styles.toolbar__status} aria-live="polite">
        {state.missing && (
          <Button
            icon={X}
            label={t(`missing.${state.missing}`)}
            ariaLabel={t("missingClear", { label: t(`missing.${state.missing}`) })}
            size="sm"
            variant="secondary"
            onClick={() => go({ missing: null })}
          />
        )}
        {filtered && (
          <Button
            icon={X}
            label={t("clear")}
            size="sm"
            variant="ghost"
            onClick={() => {
              setQ("")
              go({ q: "", genre: null, media: null, dups: null, missing: null })
            }}
          />
        )}
      </div>
    </div>
  )
}
