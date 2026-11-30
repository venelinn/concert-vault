import type { ReactNode } from "react"
import { ArrowLeft } from "lucide-react"
import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/Button"
import { Heading } from "@/components/ui/Heading"
import type { PosterArtwork } from "@/components/ui/Poster"
import { paletteIndex } from "@/lib/palette"
import styles from "./BandHero.module.scss"

type BandHeroProps = {
  name: string
  artistKey: string
  concerts: number
  facts: string[]
  backdrop: PosterArtwork | null
  logo: PosterArtwork | null
  /** Owner actions (e.g. "Same artist as…"), dev only. */
  actions?: ReactNode
}

// Band page hero: wide band photo (or a concert backdrop), logo or name, facts.
export function BandHero({ name, artistKey, concerts, facts, backdrop, logo, actions }: BandHeroProps) {
  const t = useTranslations("Bands")
  return (
    <header className={styles.hero} data-palette={paletteIndex(artistKey)}>
      {backdrop && (
        <>
          <img className={styles.hero__placeholder} src={backdrop.placeholder} alt="" aria-hidden="true" />
          <img className={styles.hero__image} src={`/art/${backdrop.id}/lg?v=${backdrop.version}`} alt="" fetchPriority="high" decoding="async" />
        </>
      )}
      <div className={styles.hero__content}>
        <Button icon={ArrowLeft} label={t("back")} variant="overlay" size="sm" isRounded href="/artists" />
        <Heading as="h1" size="hero" id="band-title" className={styles.hero__title}>
          {logo ? <img className={styles.hero__logo} src={`/art/${logo.id}/lg?v=${logo.version}`} alt={name} /> : name}
        </Heading>
        <p className={styles.hero__facts}>{[t("concerts", { count: concerts }), ...facts].join(" · ")}</p>
        {actions}
      </div>
    </header>
  )
}
