import { useFormatter, useTranslations } from "next-intl"
import { MyListButton } from "@/components/MyListButton"
import { Poster, type PosterArtwork } from "@/components/ui/Poster"
import type { CatalogItem } from "@/lib/db/queries"
import { splitArticle } from "@/lib/search/normalize"
import { concertHref, slugify, stripArtistPrefix } from "@/lib/slug"
import { formatConcertDate } from "@/lib/format-date"
import styles from "./PosterGrid.module.scss"

type PosterGridProps = {
  items: CatalogItem[]
  /** Resolved posters by concert id (one query for the whole page). */
  posters: Record<string, PosterArtwork>
  offlineSourceIds: string[]
  /** Query string of the current view, carried to the detail page as `back`. */
  backQuery?: string
  /** "show" on a band page: the caption names the show (the band is already the page title). */
  caption?: "artist" | "show"
  /** Copies per concert in open duplicate groups (badge). */
  duplicateCounts?: Record<string, number>
  /** Ids on My list. When given (local app only), concert cards get a My list toggle. */
  myList?: string[]
}

// Auto-fill poster grid (contracts/ui-screens.md "Catalog").
export function PosterGrid({ items, posters, offlineSourceIds, backQuery, caption = "artist", duplicateCounts, myList }: PosterGridProps) {
  const t = useTranslations("Common")
  const tQuality = useTranslations("Quality")
  const tBands = useTranslations("Bands")
  const format = useFormatter()
  const offline = new Set(offlineSourceIds)
  const inList = myList ? new Set(myList) : null

  return (
    <ul className={styles.grid}>
      {items.map((item, index) => {
        const artist = item.artist ?? t("unknownArtist")
        const shortDate = formatConcertDate(format, item.date, "short")
        const date = shortDate ?? t("unknownDate")
        const show = stripArtistPrefix(item.title, item.artist) ?? item.venue
        const { article, rest } = caption === "show" && show ? { article: null, rest: show } : splitArticle(artist)
        const group = item.groupCount && item.groupCount > 1 && item.artist ? item.groupCount : 0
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
              stackCount={group || undefined}
              stackLabel={concertsLabel ?? undefined}
              generated={{ artist, date: shortDate, venue: item.title ?? item.venue, paletteKey: item.artistKey }}
              badges={{ missing: item.status === "missing", offline: offline.has(item.sourceId), duplicates: group ? undefined : duplicateCounts?.[item.id] }}
              loading={index < 12 ? "eager" : "lazy"}
              action={inList && !group ? <MyListButton concertId={item.id} inList={inList.has(item.id)} appearance="compact" /> : undefined}
              caption={
                <>
                  <span className={styles.grid__artist}>
                    {article && <span className={styles.grid__article}>{article} </span>}
                    {rest}
                  </span>
                  <span className={styles.grid__meta}>{concertsLabel ?? [date, item.sourceName].filter(Boolean).join(" · ")}</span>
                </>
              }
            />
          </li>
        )
      })}
    </ul>
  )
}
