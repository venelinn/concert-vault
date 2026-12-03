import type { ReactNode } from "react"
import { cx } from "@/lib/cx"
import styles from "./Tooltip.module.scss"

type TooltipProps = {
  /** Shown under the control on hover and keyboard focus. Visual only: the control carries its own
   *  accessible name (aria-label), so this text is hidden from screen readers. */
  label: ReactNode
  children: ReactNode
  /** "end": lines up with the control's end edge (for controls near the right of a card). */
  align?: "center" | "end"
  className?: string
}

// A small label for icon-only buttons (My list, Watched, Revert).
export function Tooltip({ label, children, align = "center", className }: TooltipProps) {
  return (
    <span className={cx(styles.tooltip, className)} data-align={align}>
      {children}
      <span className={styles.tooltip__label} aria-hidden="true">
        {label}
      </span>
    </span>
  )
}
