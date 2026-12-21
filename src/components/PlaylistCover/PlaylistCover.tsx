import { ListMusic } from "lucide-react"
import type { ArtworkView } from "@/lib/artwork/repo"
import { cx } from "@/lib/cx"
import styles from "./PlaylistCover.module.scss"

type PlaylistCoverProps = {
  covers: ArtworkView[]
  size?: "card" | "hero"
  className?: string
}

// A playlist's cover (spec 011 FR-004): the first four posters in a 2×2 grid, one poster when there are
// fewer, or a plain tile with a list icon when there's none. Decorative: the card or page names it.
export function PlaylistCover({ covers, size = "card", className }: PlaylistCoverProps) {
  const shown = covers.length >= 4 ? covers.slice(0, 4) : covers.slice(0, 1)
  return (
    <div className={cx(styles.cover, className)} data-size={size} data-count={shown.length} aria-hidden="true">
      {shown.length === 0 ? (
        <ListMusic className={styles.cover__icon} />
      ) : (
        shown.map((c) => <img key={c.id} className={styles.cover__image} src={`/art/${c.id}/sm?v=${c.version}`} alt="" loading="lazy" decoding="async" />)
      )}
    </div>
  )
}
