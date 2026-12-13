import { cx } from "@/lib/cx"
import { WORDMARK_DOT, WORDMARK_LETTERS, WORDMARK_VIEWBOX } from "./wordmark"
import styles from "./Logo.module.scss"

type LogoProps = {
  className?: string
}

// The waveform mark and the Concertio wordmark (design/brand): seven rounded bars, the tallest in the
// logo red, then the name as outlined letters with the dot on the "i" in the same red. Colours come
// from tokens through classes, so the logo follows the theme. The link around it carries the
// accessible name; the art is decorative.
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

export function Logo({ className }: LogoProps) {
  return (
    <span className={cx(styles.logo, className)}>
      <svg className={styles.logo__mark} viewBox="0 0 100 100" aria-hidden="true" focusable="false">
        {BARS.map((bar, i) => (
          <rect key={bar.x} className={cx(styles.logo__bar, i === PEAK && styles["logo__bar--peak"])} x={bar.x} y={bar.y} width="8.5" height={bar.height} rx="4.25" />
        ))}
      </svg>
      <svg className={styles.logo__word} viewBox={WORDMARK_VIEWBOX} aria-hidden="true" focusable="false">
        {WORDMARK_LETTERS.map((d) => (
          <path key={d} className={styles.logo__letter} d={d} />
        ))}
        <circle className={styles.logo__dot} cx={WORDMARK_DOT.cx} cy={WORDMARK_DOT.cy} r={WORDMARK_DOT.r} />
      </svg>
    </span>
  )
}
