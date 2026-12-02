import { cx } from "@/lib/cx"
import styles from "./Logo.module.scss"

type LogoProps = {
  /** The name's two words, e.g. "Concert" and "Vault" (the second is in the accent colour). */
  name: string
  accent: string
  className?: string
}

// The waveform mark and the wordmark (design/logo, direction G): seven rounded bars, the tallest in the
// accent colour. Colours come from tokens through classes, so the mark follows the theme. The link
// around it carries the accessible name; the art is decorative.
const BARS = [
  { x: 6, y: 39, height: 22 },
  { x: 19.5, y: 29, height: 42 },
  { x: 33, y: 18, height: 64 },
  { x: 45.75, y: 4, height: 92 },
  { x: 58.5, y: 18, height: 64 },
  { x: 72, y: 29, height: 42 },
  { x: 85.5, y: 39, height: 22 },
]
const PEAK = 3

export function Logo({ name, accent, className }: LogoProps) {
  return (
    <span className={cx(styles.logo, className)}>
      <svg className={styles.logo__mark} viewBox="0 0 100 100" aria-hidden="true" focusable="false">
        {BARS.map((bar, i) => (
          <rect key={bar.x} className={cx(styles.logo__bar, i === PEAK && styles["logo__bar--peak"])} x={bar.x} y={bar.y} width="8.5" height={bar.height} rx="4.25" />
        ))}
      </svg>
      <span className={styles.logo__text}>
        {name} <span className={styles.logo__accent}>{accent}</span>
      </span>
    </span>
  )
}
