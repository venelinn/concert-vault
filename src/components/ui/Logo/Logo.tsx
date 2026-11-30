import { cx } from "@/lib/cx"
import styles from "./Logo.module.scss"

type LogoProps = {
  /** The name's two words, e.g. "Concert" and "Vault" (the second is in the accent colour). */
  name: string
  accent: string
  className?: string
}

// The vinyl mark and the wordmark (design/logo, direction F). Colours come from tokens through classes,
// so the mark follows the theme. The link around it carries the accessible name; the art is decorative.
export function Logo({ name, accent, className }: LogoProps) {
  return (
    <span className={cx(styles.logo, className)}>
      <svg className={styles.logo__mark} viewBox="0 0 100 100" aria-hidden="true" focusable="false">
        <circle className={styles.logo__rim} cx="50" cy="50" r="47" />
        <circle className={styles.logo__disc} cx="50" cy="50" r="43" />
        <circle className={styles.logo__groove} cx="50" cy="50" r="34" />
        <circle className={styles.logo__label} cx="50" cy="50" r="20" />
        <polygon className={styles.logo__play} points="44.5,41 44.5,59 59,50" />
      </svg>
      <span className={styles.logo__text}>
        {name} <span className={styles.logo__accent}>{accent}</span>
      </span>
    </span>
  )
}
