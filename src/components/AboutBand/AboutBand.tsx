import { useTranslations } from "next-intl"
import { Section } from "@/components/ui/Section"
import type { PosterArtwork } from "@/components/ui/Poster"
import { bioParagraphs } from "@/lib/bio"
import styles from "./AboutBand.module.scss"

export type BandView = {
  name: string
  biography: string | null
  bioSource: string | null
  genre: string | null
  origin: string | null
  formedYear: number | null
  website: string | null
  /** Kept for callers; not shown in this section (the owner prefers text only). */
  photo?: PosterArtwork | null
}

const VISIBLE_PARAGRAPHS = 2

// "About the band" (FR-053): facts, then the biography as readable paragraphs; the rest behind "Read more".
export function AboutBand({ band }: { band: BandView }) {
  const t = useTranslations("Band")
  const facts = [band.genre, band.origin, band.formedYear ? t("formed", { year: band.formedYear }) : null].filter(Boolean)
  const paragraphs = bioParagraphs(band.biography)
  const shown = paragraphs.slice(0, VISIBLE_PARAGRAPHS)
  const more = paragraphs.slice(VISIBLE_PARAGRAPHS)
  return (
    <Section id="about-band" title={t("title", { name: band.name })}>
      <div className={styles.band}>
        {facts.length > 0 && (
          <ul className={styles.band__facts}>
            {facts.map((f) => (
              <li key={f} className={styles.band__fact}>
                {f}
              </li>
            ))}
          </ul>
        )}
        {shown.map((p, i) => (
          <p key={i} className={styles.band__bio}>
            {p}
          </p>
        ))}
        {more.length > 0 && (
          <details className={styles.band__more}>
            <summary>{t("readMore")}</summary>
            {more.map((p, i) => (
              <p key={i} className={styles.band__bio}>
                {p}
              </p>
            ))}
          </details>
        )}
        {band.bioSource && <p className={styles.band__source}>{t(`source.${band.bioSource}`)}</p>}
      </div>
    </Section>
  )
}
