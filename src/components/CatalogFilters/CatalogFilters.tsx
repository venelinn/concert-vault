"use client"

import { useTranslations } from "next-intl"
import { Switch } from "@/components/ui/Switch"
import type { CatalogFacets } from "@/lib/db/queries"
import type { SoundTag } from "@/lib/scan/quality"
import type { CatalogState, QualityTier } from "@/lib/search/url-state"
import styles from "./CatalogFilters.module.scss"

type CatalogFiltersProps = {
  /** Keeps ids unique: the fields render in the sidebar and, on narrow screens, in the drawer. */
  idPrefix: string
  state: CatalogState
  facets: CatalogFacets
  /** Show the My list switch (local app only). */
  myList?: boolean
  onChange: (next: Partial<CatalogState>) => void
}

/** Message keys for the picture tiers (Catalog.quality.*). */
export const QUALITY_LABEL_KEYS: Record<QualityTier, string> = { "4K": "uhd", "Full HD": "fhd", HD: "hd", SD: "sd" }

/** Message keys for the sound tags (Catalog.sound.*). */
export const SOUND_LABEL_KEYS: Record<SoundTag, string> = { immersive: "immersive", "7.1": "s71", "5.1": "s51", stereo: "stereo", dts: "dts", lossless: "lossless", hires: "hires" }

const toggle = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value])

// The filter fields shown in the catalog's left sidebar (or its drawer on narrow screens). Every
// change applies at once; within a section choices widen the results, across sections they narrow
// them. All state stays in the URL.
export function CatalogFilters({ idPrefix, state, facets, myList = false, onChange }: CatalogFiltersProps) {
  const t = useTranslations("Catalog")
  const picked = new Set(state.genres.map((g) => g.toLowerCase()))

  const chip = (label: string, pressed: boolean, onClick: () => void, count?: number) => (
    <button key={label} type="button" className={styles.filters__chip} aria-pressed={pressed} onClick={onClick}>
      {label}
      {count !== undefined && <span className={styles["filters__chip-count"]}>{count}</span>}
    </button>
  )

  return (
    <div className={styles.filters}>
      {myList && <Switch id={`${idPrefix}-my-list`} label={t("myListFilter")} checked={state.list} onChange={() => onChange({ list: !state.list })} />}


      {[facets.types.concert, facets.types.film, facets.types.clip].filter((n) => n > 0).length > 1 && (
        <fieldset className={styles.filters__group}>
          <legend className={styles.filters__legend}>{t("typeLabel")}</legend>
          <div className={styles.filters__chips}>
            {chip(t("type.concert"), state.type === "concert", () => onChange({ type: state.type === "concert" ? null : "concert" }), facets.types.concert)}
            {facets.types.film > 0 && chip(t("type.film"), state.type === "film", () => onChange({ type: state.type === "film" ? null : "film" }), facets.types.film)}
            {facets.types.clip > 0 && chip(t("type.clip"), state.type === "clip", () => onChange({ type: state.type === "clip" ? null : "clip" }), facets.types.clip)}
          </div>
        </fieldset>
      )}

      {facets.qualities.length > 0 && (
        <fieldset className={styles.filters__group}>
          <legend className={styles.filters__legend}>{t("qualityLabel")}</legend>
          <div className={styles.filters__chips}>
            {facets.qualities.map((q) =>
              chip(t(`quality.${QUALITY_LABEL_KEYS[q.quality]}`), state.quality.includes(q.quality), () => onChange({ quality: toggle<QualityTier>(state.quality, q.quality) }), q.count),
            )}
          </div>
        </fieldset>
      )}

      {facets.sounds.length > 0 && (
        <fieldset className={styles.filters__group}>
          <legend className={styles.filters__legend}>{t("soundLabel")}</legend>
          <div className={styles.filters__chips}>
            {facets.sounds.map((s) =>
              chip(t(`sound.${SOUND_LABEL_KEYS[s.sound]}`), state.sound.includes(s.sound), () => onChange({ sound: toggle<SoundTag>(state.sound, s.sound) }), s.count),
            )}
          </div>
        </fieldset>
      )}

      {facets.decades.length > 0 && (
        <fieldset className={styles.filters__group}>
          <legend className={styles.filters__legend}>{t("decadeLabel")}</legend>
          <div className={styles.filters__chips}>
            {facets.decades.map((d) => chip(t("decadeValue", { decade: d.decade }), state.decades.includes(d.decade), () => onChange({ decades: toggle(state.decades, d.decade) }), d.count))}
          </div>
        </fieldset>
      )}

      {facets.genres.length > 0 && (
        <fieldset className={styles.filters__group}>
          <legend className={styles.filters__legend}>{t("genreLabel")}</legend>
          <ul className={styles.filters__list}>
            {facets.genres.map((g) => (
              <li key={g.genre}>
                <label className={styles.filters__option}>
                  <input
                    type="checkbox"
                    checked={picked.has(g.genre.toLowerCase())}
                    onChange={() =>
                      onChange({
                        genres: picked.has(g.genre.toLowerCase()) ? state.genres.filter((x) => x.toLowerCase() !== g.genre.toLowerCase()) : [...state.genres, g.genre],
                      })
                    }
                  />
                  <span className={styles["filters__option-label"]}>{g.genre}</span>
                  <span className={styles["filters__chip-count"]}>{g.count}</span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      )}
    </div>
  )
}
