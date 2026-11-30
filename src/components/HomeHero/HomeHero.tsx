import { Info, Users } from "lucide-react"
import { useFormatter, useTranslations } from "next-intl"
import type { ReactNode } from "react"
import { Button } from "@/components/ui/Button"
import { Heading } from "@/components/ui/Heading"
import type { PosterArtwork } from "@/components/ui/Poster"
import { QualityBadges } from "@/components/ui/QualityBadges"
import { formatConcertDate } from "@/lib/format-date"
import { paletteIndex } from "@/lib/palette"
import type { Badge } from "@/lib/scan/quality"
import styles from "./HomeHero.module.scss"

type HomeHeroProps = {
  artist: string
  artistKey: string | null
  show: string | null
  date: string | null
  plot: string | null
  badges: Badge[]
  backdrop: PosterArtwork | null
  logo: PosterArtwork | null
  href: string
  bandHref: string | null
  /** The main action ("Play in VLC"), first in the row; absent where playing isn't possible. */
  play?: ReactNode
}

// Featured concert of the day (FR-038): full-bleed backdrop, logo or name, plot, two actions.
export function HomeHero(props: HomeHeroProps) {
  const t = useTranslations("Home")
  const format = useFormatter()
  return (
    <header className={styles.hero} data-palette={paletteIndex(props.artistKey)}>
      {props.backdrop && (
        <>
          <img className={styles.hero__placeholder} src={props.backdrop.placeholder} alt="" aria-hidden="true" />
          <img className={styles.hero__image} src={`/art/${props.backdrop.id}/lg?v=${props.backdrop.version}`} alt="" fetchPriority="high" decoding="async" />
        </>
      )}
      <div className={styles.hero__content}>
        <p className={styles.hero__eyebrow}>{t("featured")}</p>
        <Heading as="h1" size="hero" className={styles.hero__title}>
          {props.logo ? <img className={styles.hero__logo} src={`/art/${props.logo.id}/lg?v=${props.logo.version}`} alt={props.artist} /> : props.artist}
        </Heading>
        <div className={styles.hero__meta}>
          <p className={styles.hero__show}>{[props.show, formatConcertDate(format, props.date)].filter(Boolean).join(" · ")}</p>
          <QualityBadges badges={props.badges} size="sm" />
        </div>
        {props.plot && <p className={styles.hero__plot}>{props.plot}</p>}
        {/* Same order and weight as the concert page: one red main action, quiet secondary ones. */}
        <div className={styles.hero__actions}>
          {props.play}
          <Button icon={Info} label={t("details")} variant="overlay" isRounded href={props.href} />
          {props.bandHref && <Button icon={Users} label={t("band")} variant="overlay" isRounded href={props.bandHref} />}
        </div>
      </div>
    </header>
  )
}
