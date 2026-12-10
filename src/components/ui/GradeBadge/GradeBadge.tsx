import type { BackdropGrade } from "@/lib/artwork/backdrop-grade"
import { cx } from "@/lib/cx"
import styles from "./GradeBadge.module.scss"

type GradeBadgeProps = {
  grade: BackdropGrade
  /** Visible text, for example the image size. */
  text: string
  /** The grade in words, read by screen readers (the dot's colour alone isn't enough). */
  label: string
  /** Placement (the parent positions the badge over an image). */
  className?: string
}

// Backdrop grade on an image (spec 009): a coloured dot (good · soft · poor) and the size, on a dark scrim.
export function GradeBadge({ grade, text, label, className }: GradeBadgeProps) {
  return (
    <span className={cx(styles.grade, className)} data-grade={grade}>
      <span className={styles.grade__dot} aria-hidden="true" />
      {text}
      <span className={styles.grade__label}>{label}</span>
    </span>
  )
}
