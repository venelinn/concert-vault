import type { ReactNode } from "react"
import { useFormatter, useTranslations } from "next-intl"
import { Poster, type PosterArtwork } from "@/components/ui/Poster"
import type { CatalogItem } from "@/lib/db/queries"
import { bestSound } from "@/lib/scan/quality"
import { splitArticle } from "@/lib/search/normalize"
import { concertHref, slugify, stripArtistPrefix } from "@/lib/slug"
import { formatConcertDate } from "@/lib/format-date"
import { isVarious } from "@/lib/various"
import styles from "./PosterGrid.module.scss"

type PosterGridProps<T extends CatalogItem> = {
  items: T[]
  /** Resolved posters by concert id (one query for the whole page). */
  posters: Record<string, PosterArtwork>
  offlineSourceIds: string[]
  /** Query string of the current view, carried to the detail page as `back`. */
  backQuery?: string
  /** "show" on a band page: the caption names the show (the band is already the page title). */
  caption?: "artist" | "show"
  /** Copies per concert in open duplicate groups (badge). */
  duplicateCounts?: Record<string, number>
  /** Corner toggle on concert cards (not band groups): My list locally, My picks on the published
   *  copy. Passed in so this grid never imports a server action (the published copy is static). */
  action?: (item: T) => ReactNode
  /** Caption detail on concert cards in place of the source name, e.g. the size on the published
   *  copy (spec 004). */
  meta?: (item: T) => string | null
}

// Auto-fill poster grid (contracts/ui-screens.md "Catalog").
export function PosterGrid<T extends CatalogItem>({ items, posters, offlineSourceIds, backQuery, caption = "artist", duplicateCounts, action, meta }: PosterGridProps<T>) {
  const t = useTranslations("Common")
  const tQuality = useTranslations("Quality")
  const soundOf = (q: CatalogItem["quality"]) => {
    const key = bestSound(q)
    return key ? tQuality(`bestSound.${key}`) : null
  }
  const tBands = useTranslations("Bands")
  const format = useFormatter()
  const offline = new Set(offlineSourceIds)

  return (
    <ul className={styles.grid}>
      {items.map((item, index) => {
        const artist = item.artist ?? t("unknownArtist")
        const shortDate = formatConcertDate(format, item.date, "short")
        const date = shortDate ?? t("unknownDate")
        const show = stripArtistPrefix(item.title, item.artist) ?? item.venue
        const group = item.groupCount && item.groupCount > 1 && item.artist ? item.groupCount : 0
        // A single "Various Artists" card is named by its show instead (a band group stays the band).
        const byShow = caption === "show" || (!group && isVarious(item.artist))
        const { article, rest } = byShow && show ? { article: null, rest: show } : splitArticle(artist)
        // A band group opens the band page with all of its concerts; a single concert opens itself.
        const href = group
          ? `/artists/${slugify(item.artist ?? "")}`
          : concertHref({ id: item.id, artist: item.artist, title: item.title, venue: item.venue, date: item.date }, backQuery || undefined)
        const concertsLabel = group ? tBands("concerts", { count: group }) : null
        const label = group
          ? `${artist}, ${tBands("concerts", { count: group })}`
          : [artist, formatConcertDate(format, item.date), item.title ?? item.venue, item.city].filter(Boolean).join(", ")
        return (
          <li key={item.id} className={styles.grid__item}>
            <Poster
              href={href}
              label={label}
              artwork={posters[item.id] ?? null}
              qualityLabel={item.quality?.resolution ? tQuality(`resolution.${item.quality.resolution}`) : null}
              resolution={item.quality?.resolution ?? null}
              soundLabel={soundOf(item.quality)}
              stackCount={group || undefined}
              stackLabel={concertsLabel ?? undefined}
              generated={{ artist, date: shortDate, venue: item.title ?? item.venue, paletteKey: item.artistKey }}
              badges={{ film: !group && item.film, clip: !group && item.clip, home: !group && item.home, missing: item.status === "missing", offline: offline.has(item.sourceId), duplicates: group ? undefined : duplicateCounts?.[item.id] }}
              loading={index < 12 ? "eager" : "lazy"}
              action={group ? undefined : action?.(item)}
              caption={
                <>
                  <span className={styles.grid__artist}>
                    {article && <span className={styles.grid__article}>{article} </span>}
                    {rest}
                  </span>
                  <span className={styles.grid__meta}>{concertsLabel ?? [date, meta ? meta(item) : item.sourceName].filter(Boolean).join(" · ")}</span>
                </>
              }
            />
          </li>
        )
      })}
    </ul>
  )
}
