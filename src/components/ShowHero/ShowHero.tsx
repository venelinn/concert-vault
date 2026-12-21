import type { ReactNode } from "react"
import { useTranslations } from "next-intl"
import { HeroBackdrop } from "@/components/ConcertHero/HeroBackdrop"
import { Breadcrumbs } from "@/components/ui/Breadcrumbs"
import { Heading } from "@/components/ui/Heading"
import type { ArtworkView } from "@/lib/artwork/repo"
import styles from "./ShowHero.module.scss"

type ShowHeroProps = {
  name: string
  plot: string | null
  /** "2020 · 10 episodes · 7h 26m". */
  meta: string[]
  backdrop: ArtworkView | null
  /** Play (the next episode) and the owner's tools. */
  actions: ReactNode
  /** "Next: S1 · E3 Police And Sting". */
  next: string | null
}

// A TV show's header (spec 013 US1), streaming style like the concert page: an episode's frame behind,
// scrims from the left and bottom, the show's name, facts, what it's about, and Play for the next episode.
export function ShowHero({ name, plot, meta, backdrop, actions, next }: ShowHeroProps) {
  const t = useTranslations("Documentaries")
  return (
    <header className={styles.hero} data-backdrop={backdrop ? "true" : undefined}>
      {backdrop && <HeroBackdrop className={styles.hero__image} src={`/art/${backdrop.id}/lg?v=${backdrop.version}`} />}
      <div className={styles.hero__content}>
        <Breadcrumbs label={t("breadcrumbs")} items={[{ label: t("back"), href: "/documentaries" }, { label: name }]} />
        <div className={styles.hero__heading}>
          <p className={styles.hero__kind}>{t("kind")}</p>
          <Heading as="h1" size="hero" className={styles.hero__title}>
            {name}
          </Heading>
        </div>
        <ul className={styles.hero__meta}>
          {meta.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
        {plot && <p className={styles.hero__plot}>{plot}</p>}
        <div className={styles.hero__actions}>{actions}</div>
        {next && <p className={styles.hero__next}>{next}</p>}
      </div>
    </header>
  )
}
