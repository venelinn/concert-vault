import type { ReactNode } from "react"
import { useFormatter, useTranslations } from "next-intl"
import { Poster, type PosterArtwork } from "@/components/ui/Poster"
import { Shelf } from "@/components/ui/Shelf"
import type { CatalogItem } from "@/lib/db/queries"
import { bestSound } from "@/lib/scan/quality"
import { formatConcertDate } from "@/lib/format-date"
import { splitArticle } from "@/lib/search/normalize"
import { concertHref, stripArtistPrefix } from "@/lib/slug"
import { isVarious } from "@/lib/various"
import styles from "./ConcertShelf.module.scss"

type ConcertShelfProps = { id: string; title: string; seeAllHref?: string | null; items: CatalogItem[]; posters: Map<string, PosterArtwork>; progress?: Map<string, number>
  /** Corner toggle per poster (My list locally, My picks when published); passed in, never imported. */
  action?: (item: CatalogItem) => ReactNode
  /** Entrance animation on load (Home). */
  intro?: boolean }

// A Shelf of concert posters with artist + date captions.
export function ConcertShelf({ id, title, seeAllHref, items, posters, progress, action, intro }: ConcertShelfProps) {
  const t = useTranslations("Common")
  const tq = useTranslations("Quality")
  const soundOf = (q: CatalogItem["quality"]) => {
    const key = bestSound(q)
    return key ? tq(`bestSound.${key}`) : null
  }
  const format = useFormatter()
  return (
    <Shelf
      intro={intro}
      id={id}
      title={title}
      seeAllHref={seeAllHref ?? undefined}
      items={items.map((item, i) => {
        const artist = item.artist ?? t("unknownArtist")
        const show = stripArtistPrefix(item.title, item.artist) ?? item.venue
        // A "Various Artists" card is named by its show, the artist going under it (as in the catalog).
        const byShow = isVarious(item.artist) && Boolean(show)
        const { article, rest } = byShow ? { article: null, rest: show } : splitArticle(artist)
        const date = formatConcertDate(format, item.date, "short")
        return {
          key: item.id,
          node: (
            <Poster
              href={concertHref({ id: item.id, artist: item.artist, title: item.title, venue: item.venue, date: item.date })}
              label={[artist, show, formatConcertDate(format, item.date)].filter(Boolean).join(", ")}
              artwork={posters.get(item.id) ?? null}
              generated={{ artist, date, venue: show, paletteKey: item.artistKey }}
              qualityLabel={item.quality?.resolution ? tq(`resolution.${item.quality.resolution}`) : null}
              resolution={item.quality?.resolution ?? null}
              soundLabel={soundOf(item.quality)}
              loading={i < 7 ? "eager" : "lazy"}
              fetchPriority={i < 7 ? undefined : "low"}
              progress={progress?.get(item.id)}
              action={action?.(item)}
              caption={
                <>
                  <span className={styles.shelf__artist}>
                    {article && <span className={styles.shelf__article}>{article} </span>}
                    {rest}
                  </span>
                  <span className={styles.shelf__meta}>{[date, byShow ? artist : show].filter(Boolean).join(" · ")}</span>
                </>
              }
            />
          ),
        }
      })}
    />
  )
}
