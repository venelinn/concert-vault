import Link from "next/link"
import { useTranslations } from "next-intl"
import type { PosterArtwork } from "@/components/ui/Poster"
import { paletteIndex } from "@/lib/palette"
import styles from "./BandGrid.module.scss"

export type BandCard = {
  slug: string
  name: string
  artistKey: string
  concerts: number
  genre: string | null
  /** Band photo, else a concert poster, else initials. */
  image: PosterArtwork | null
}

function initials(name: string): string {
  return name
    .replace(/^the\s+/i, "")
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("")
}

/** The round band portrait (photo, poster or initials); `size="sm"` for pickers and lists. */
export function BandAvatar({ band, size = "lg", eager = false }: { band: Pick<BandCard, "name" | "artistKey" | "image">; size?: "sm" | "lg"; eager?: boolean }) {
  return (
    <span className={styles.grid__avatar} data-palette={paletteIndex(band.artistKey)} data-size={size} aria-hidden="true">
      {band.image ? (
        <img src={`/art/${band.image.id}/sm?v=${band.image.version}`} alt="" loading={eager ? "eager" : "lazy"} decoding="async" className={styles.grid__img} />
      ) : (
        <span className={styles.grid__initials}>{initials(band.name)}</span>
      )}
    </span>
  )
}

/** One round band portrait card (used by the grid and by the Home "Bands" shelf). */
export function BandTile({ band, eager = false }: { band: BandCard; eager?: boolean }) {
  const t = useTranslations("Bands")
  return (
    <Link href={`/artists/${band.slug}`} className={styles.grid__card}>
      <BandAvatar band={band} eager={eager} />
      <span className={styles.grid__name}>{band.name}</span>
      <span className={styles.grid__meta}>{[t("concerts", { count: band.concerts }), band.genre].filter(Boolean).join(" · ")}</span>
    </Link>
  )
}

// Round band portraits, YouTube Music style (FR-056).
export function BandGrid({ bands }: { bands: BandCard[] }) {
  return (
    <ul className={styles.grid}>
      {bands.map((b, i) => (
        <li key={b.artistKey}>
          <BandTile band={b} eager={i < 18} />
        </li>
      ))}
    </ul>
  )
}
