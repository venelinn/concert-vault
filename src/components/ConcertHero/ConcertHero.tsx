import { Disc3, Film, HardDrive, Music } from "lucide-react"
import { useFormatter, useTranslations } from "next-intl"
import type { ReactNode } from "react"
import { Breadcrumbs } from "@/components/ui/Breadcrumbs"
import { Chip } from "@/components/ui/Chip"
import { Heading } from "@/components/ui/Heading"
import type { PosterArtwork } from "@/components/ui/Poster"
import { QualityBadges } from "@/components/ui/QualityBadges"
import type { Badge } from "@/lib/scan/quality"
import { formatConcertDate } from "@/lib/format-date"
import { paletteIndex } from "@/lib/palette"
import { splitArticle } from "@/lib/search/normalize"
import { slugify, stripArtistPrefix } from "@/lib/slug"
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
  /** The catalog view to go back to (keeps its filters and sort). */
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
  const show = stripArtistPrefix(props.title, props.artist)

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
        <Breadcrumbs
          label={t("breadcrumb")}
          items={[
            { label: t("crumbCatalog"), href: props.backHref },
            ...(props.artist ? [{ label: props.artist, href: `/artists/${slugify(props.artist)}` }] : []),
            { label: stripArtistPrefix(props.title, props.artist) ?? props.venue ?? formatConcertDate(format, props.date) ?? t("crumbConcert") },
          ]}
        />
        <div className={styles.hero__heading}>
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
          {show && <p className={styles.hero__show}>{show}</p>}
        </div>

        {/* One line of facts: when, where, how long, picture and sound. */}
        <ul className={styles.hero__meta} aria-label={t("details")}>
          <li>{formatConcertDate(format, props.date) ?? tCommon("unknownDate")}</li>
          {place && <li>{place}</li>}
          {props.durationSeconds !== null && <li>{hours > 0 ? t("durationHours", { hours, minutes }) : t("durationMinutes", { minutes })}</li>}
          {props.badges.length > 0 && (
            <li className={styles["hero__meta-badges"]}>
              <QualityBadges badges={props.badges} size="sm" />
            </li>
          )}
          {props.missing && (
            <li>
              <Chip tone="warning">{t("missing")}</Chip>
            </li>
          )}
        </ul>

        {props.plot && <p className={styles.hero__plot}>{props.plot}</p>}

        {props.actions && <div className={styles.hero__actions}>{props.actions}</div>}

        {/* The files themselves: least important, so last and quiet. */}
        <ul className={styles.hero__files} aria-label={t("fileDetails")}>
          <li>
            {props.mediaType === "video" ? <Film aria-hidden="true" /> : <Music aria-hidden="true" />}
            {props.format}
          </li>
          {props.totalBytes > 0 && (
            <li>
              <Disc3 aria-hidden="true" />
              {format.number(props.totalBytes / 1e9, { style: "unit", unit: "gigabyte", maximumFractionDigits: 1 })}
            </li>
          )}
          {props.sourceName && (
            <li className={props.sourceOnline ? undefined : styles["hero__files-offline"]}>
              <HardDrive aria-hidden="true" />
              {props.sourceOnline ? props.sourceName : t("sourceOffline", { name: props.sourceName })}
            </li>
          )}
        </ul>
      </div>
    </header>
  )
}
