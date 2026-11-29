import { paletteIndex } from "@/lib/palette"
import { splitArticle } from "@/lib/search/normalize"
import styles from "./GeneratedPoster.module.scss"

type GeneratedPosterProps = {
  /** Display strings, already localized ("Unknown artist" etc. resolved by the caller). */
  artist: string
  date?: string | null
  venue?: string | null
  /** Normalized artist key; drives the palette so an artist always looks the same. */
  paletteKey: string | null
}

// Designed typographic poster used when a concert has no artwork (FR-033 step 5, research R11).
export function GeneratedPoster({ artist, date, venue, paletteKey }: GeneratedPosterProps) {
  const { article, rest } = splitArticle(artist)
  return (
    <span className={styles.generated} data-palette={paletteIndex(paletteKey)} aria-hidden="true">
      <span className={styles.generated__date}>{date}</span>
      <span className={styles.generated__artist}>
        {article && <span className={styles.generated__article}>{article} </span>}
        {rest}
      </span>
      {venue && <span className={styles.generated__venue}>{venue}</span>}
    </span>
  )
}
