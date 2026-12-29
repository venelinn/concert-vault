import { Disc3, Film, HardDrive, Music } from "lucide-react"
import { useFormatter, useTranslations } from "next-intl"
import type { ReactNode } from "react"
import { Breadcrumbs } from "@/components/ui/Breadcrumbs"
import { Chip } from "@/components/ui/Chip"
import { Heading } from "@/components/ui/Heading"
import { isVarious } from "@/lib/various"
import type { PosterArtwork } from "@/components/ui/Poster"
import { QualityBadges } from "@/components/ui/QualityBadges"
import type { Badge } from "@/lib/scan/quality"
import { formatConcertDate } from "@/lib/format-date"
import { paletteIndex } from "@/lib/palette"
import { splitArticle } from "@/lib/search/normalize"
import { slugify, stripArtistPrefix } from "@/lib/slug"
import { HeroBackdrop } from "./HeroBackdrop"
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
  /** A documentary or movie rather than a concert recording. */
  film?: boolean
  /** One song, a music video or a short excerpt. */
  clip?: boolean
  /** A home video (spec 018). */
  home?: boolean
  /** The home video playlist it belongs to: its breadcrumb is Playlists → that list. */
  homeList?: { name: string; href: string } | null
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
  /** Owner tools (Find cover, Save to folder, Fix details): same row as the actions, at its far end. */
  tools?: ReactNode
  /** Who played (multi-artist events), as pills under the title. */
  performers?: ReactNode
}

// Full-bleed detail hero (FR-041, contracts/ui-screens.md "Concert"): backdrop behind a dark
// gradient, large title, detail chips. The backdrop is the page's LCP image → fetchpriority high.
export function ConcertHero(props: ConcertHeroProps) {
  const t = useTranslations("Concert")
  const tCommon = useTranslations("Common")
  const tPoster = useTranslations("Poster")
  const format = useFormatter()
  const artist = props.artist ?? tCommon("unknownArtist")
  const { article, rest } = splitArticle(artist)
  const hours = props.durationSeconds ? Math.floor(props.durationSeconds / 3600) : 0
  const minutes = props.durationSeconds ? Math.round((props.durationSeconds % 3600) / 60) : 0
  // With a proper show title (NFO/online), the file-derived "venue" is usually a variant of it: show only the city.
  const place = (props.title ? [props.city] : [props.venue, props.city]).filter(Boolean).join(", ")
  const show = stripArtistPrefix(props.title, props.artist)
  // "Various Artists" says little: the show's title becomes the heading and the artist line goes under it.
  const swap = isVarious(props.artist) && Boolean(show) && !props.logo
  const heading = swap ? { article: null, rest: show } : { article, rest }
  const subtitle = swap ? artist : show

  return (
    <header className={styles.hero} data-palette={paletteIndex(props.artistKey)} data-backdrop={props.backdrop ? "true" : undefined}>
      {props.backdrop && <HeroBackdrop className={styles.hero__image} src={`/art/${props.backdrop.id}/lg?v=${props.backdrop.version}`} />}
      <div className={styles.hero__content}>
        <Breadcrumbs
          label={t("breadcrumb")}
          items={[
            // Spec 018: a home video lives under Playlists → Home videos, never under Concerts or a band.
            ...(props.home
              ? [
                  { label: t("crumbPlaylists"), href: "/playlists" },
                  { label: props.homeList?.name ?? t("crumbHomeVideos"), href: props.homeList?.href ?? "/playlists" },
                ]
              : [
                  { label: t("crumbCatalog"), href: props.backHref },
                  ...(props.artist ? [{ label: props.artist, href: `/artists/${slugify(props.artist)}` }] : []),
                ]),
            { label: stripArtistPrefix(props.title, props.artist) ?? props.venue ?? formatConcertDate(format, props.date) ?? t("crumbConcert") },
          ]}
        />
        <div className={styles.hero__heading}>
          <Heading as="h1" size="hero" id="concert-title" tabIndex={-1} className={styles.hero__title}>
            {props.logo ? (
              <img className={styles.hero__logo} src={`/art/${props.logo.id}/lg?v=${props.logo.version}`} alt={artist} />
            ) : (
              <>
                {heading.article && <span className={styles.hero__article}>{heading.article} </span>}
                {heading.rest}
              </>
            )}
          </Heading>
          {subtitle && <p className={styles.hero__show}>{subtitle}</p>}
        </div>

        {props.performers}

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
          {props.film && (
            <li>
              <Chip>{tPoster("film")}</Chip>
            </li>
          )}
          {props.clip && (
            <li>
              <Chip>{tPoster("clip")}</Chip>
            </li>
          )}
          {props.home && (
            <li>
              <Chip>{tPoster("home")}</Chip>
            </li>
          )}
          {props.missing && (
            <li>
              <Chip tone="warning">{t("missing")}</Chip>
            </li>
          )}
        </ul>

        {props.plot && <p className={styles.hero__plot}>{props.plot}</p>}

        {(props.actions || props.tools) && (
          <div className={styles.hero__actions}>
            {props.actions && <div className={styles["hero__actions-main"]}>{props.actions}</div>}
            {props.tools && <div className={styles.hero__tools}>{props.tools}</div>}
          </div>
        )}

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
