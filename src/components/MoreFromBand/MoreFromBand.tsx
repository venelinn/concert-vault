import { useFormatter, useTranslations } from "next-intl"
import { Poster, type PosterArtwork } from "@/components/ui/Poster"
import { Shelf } from "@/components/ui/Shelf"
import { formatConcertDate } from "@/lib/format-date"
import { concertHref, slugify, stripArtistPrefix } from "@/lib/slug"
import styles from "./MoreFromBand.module.scss"

export type OtherConcert = { id: string; artist: string | null; date: string | null; venue: string | null; title: string | null; artist_key: string | null }

type MoreFromBandProps = {
  artist: string | null
  concerts: OtherConcert[]
  posters: Map<string, PosterArtwork>
  /** Overrides the "More from <band>" title (e.g. "Also in your collection"). */
  title?: string
  id?: string
}

// "More from <band>" shelf on a concert page; "See all" opens the band page.
export function MoreFromBand({ artist, concerts, posters, title, id = "more-from-band" }: MoreFromBandProps) {
  const t = useTranslations("Concert")
  const format = useFormatter()
  if (concerts.length === 0) return null
  return (
    <Shelf
      intro
      id={id}
      title={title ?? t("moreFrom", { artist: artist ?? "" })}
      seeAllHref={title ? undefined : artist ? `/artists/${slugify(artist)}` : undefined}
      items={concerts.map((o) => ({
        key: o.id,
        node: (
          <Poster
            href={concertHref({ id: o.id, artist: o.artist, title: o.title, venue: o.venue, date: o.date })}
            label={[o.artist, formatConcertDate(format, o.date), stripArtistPrefix(o.title, o.artist) ?? o.venue].filter(Boolean).join(", ")}
            artwork={posters.get(o.id) ?? null}
            generated={{ artist: o.artist ?? "", date: formatConcertDate(format, o.date, "short"), venue: stripArtistPrefix(o.title, o.artist) ?? o.venue, paletteKey: o.artist_key }}
            caption={
              // Show name, then the date (mock): a row of covers alone doesn't say which concert is which.
              <>
                <span className={styles.more__show}>{stripArtistPrefix(o.title, o.artist) ?? o.venue ?? formatConcertDate(format, o.date, "short")}</span>
                {(stripArtistPrefix(o.title, o.artist) ?? o.venue) && o.date && <span className={styles.more__date}>{formatConcertDate(format, o.date, "short")}</span>}
              </>
            }
          />
        ),
      }))}
    />
  )
}
