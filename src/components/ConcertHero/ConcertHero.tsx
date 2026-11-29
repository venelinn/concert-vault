import { ArrowLeft, Clock, Disc3, Film, HardDrive, Music } from "lucide-react"
import { useFormatter, useTranslations } from "next-intl"
import type { ReactNode } from "react"
import { Button } from "@/components/ui/Button"
import { Chip } from "@/components/ui/Chip"
import { Heading } from "@/components/ui/Heading"
import type { PosterArtwork } from "@/components/ui/Poster"
import { QualityBadges } from "@/components/ui/QualityBadges"
import type { Badge } from "@/lib/scan/quality"
import { formatConcertDate } from "@/lib/format-date"
import { paletteIndex } from "@/lib/palette"
import { splitArticle } from "@/lib/search/normalize"
import styles from "./ConcertHero.module.scss"

type ConcertHeroProps = {
  artist: string | null
  date: string | null
  venue: string | null
  city: string | null
  format: string
  mediaType: "audio" | "video"
  durationSeconds: number | null
  /** 0 hides the size (published copy). */
  totalBytes: number
  /** Empty hides the source chip (published copy). */
  sourceName: string
  sourceOnline: boolean
  missing: boolean
  artistKey: string | null
  backdrop: PosterArtwork | null
  backHref: string
  badges: Badge[]
  /** Show title (NFO / online match), shown above the place. */
  title: string | null
  plot: string | null
  /** Band logo replaces the text title (FR-053). */
  logo: PosterArtwork | null
  actions?: ReactNode
}

// Full-bleed detail hero (FR-041, contracts/ui-screens.md "Concert"): backdrop behind a dark
// gradient, large title, detail chips. The backdrop is the page's LCP image → fetchpriority high.
export function ConcertHero(props: ConcertHeroProps) {
  const t = useTranslations("Concert")
  const tCommon = useTranslations("Common")
  const format = useFormatter()
  const artist = props.artist ?? tCommon("unknownArtist")
  const { article, rest } = splitArticle(artist)
  const hours = props.durationSeconds ? Math.floor(props.durationSeconds / 3600) : 0
  const minutes = props.durationSeconds ? Math.round((props.durationSeconds % 3600) / 60) : 0
  // With a proper show title (NFO/online), the file-derived "venue" is usually a variant of it: show only the city.
  const place = (props.title ? [props.city] : [props.venue, props.city]).filter(Boolean).join(", ")

  return (
    <header className={styles.hero} data-palette={paletteIndex(props.artistKey)}>
      {props.backdrop && (
        <>
          <img className={styles.hero__placeholder} src={props.backdrop.placeholder} alt="" aria-hidden="true" />
          <img
            className={styles.hero__image}
            src={`/art/${props.backdrop.id}/lg?v=${props.backdrop.version}`}
            alt=""
            fetchPriority="high"
            decoding="async"
          />
        </>
      )}
      <div className={styles.hero__content}>
        <Button icon={ArrowLeft} label={t("back")} variant="overlay" size="sm" isRounded href={props.backHref} />
        <p className={styles.hero__date}>{formatConcertDate(format, props.date) ?? tCommon("unknownDate")}</p>
        <Heading as="h1" size="hero" id="concert-title" tabIndex={-1} className={styles.hero__title}>
          {props.logo ? (
            <img className={styles.hero__logo} src={`/art/${props.logo.id}/lg?v=${props.logo.version}`} alt={artist} />
          ) : (
            <>
              {article && <span className={styles.hero__article}>{article} </span>}
              {rest}
            </>
          )}
        </Heading>
        {props.title && <p className={styles.hero__show}>{props.title}</p>}
        {place && place !== props.title && <p className={styles.hero__place}>{place}</p>}
        {props.plot && <p className={styles.hero__plot}>{props.plot}</p>}
        <QualityBadges badges={props.badges} />
        <ul className={styles.hero__chips} aria-label={t("details")}>
          {props.missing && (
            <li>
              <Chip tone="warning">{t("missing")}</Chip>
            </li>
          )}
          <li>
            <Chip icon={props.mediaType === "video" ? Film : Music} tone="strong">
              {props.format}
            </Chip>
          </li>
          {props.durationSeconds !== null && (
            <li>
              <Chip icon={Clock}>{hours > 0 ? t("durationHours", { hours, minutes }) : t("durationMinutes", { minutes })}</Chip>
            </li>
          )}
          {props.totalBytes > 0 && (
            <li>
              <Chip icon={Disc3}>
                {format.number(props.totalBytes / 1e9, { style: "unit", unit: "gigabyte", maximumFractionDigits: 1 })}
              </Chip>
            </li>
          )}
          {props.sourceName && (
            <li>
              <Chip icon={HardDrive} tone={props.sourceOnline ? "default" : "warning"}>
                {props.sourceOnline ? props.sourceName : t("sourceOffline", { name: props.sourceName })}
              </Chip>
            </li>
          )}
        </ul>
        {props.actions}
      </div>
    </header>
  )
}
