import type { LucideIcon } from "lucide-react"
import type { ReactNode } from "react"
import { cx } from "@/lib/cx"
import styles from "./Chip.module.scss"

type ChipProps = {
  children: ReactNode
  icon?: LucideIcon
  tone?: "default" | "strong" | "warning" | "success" | "muted"
  className?: string
}

export function Chip({ children, icon: Icon, tone = "default", className }: ChipProps) {
  return (
    <span className={cx(styles.chip, styles[`chip--${tone}`], className)}>
      {Icon && <Icon className={styles.chip__icon} aria-hidden="true" />}
      {children}
    </span>
  )
}
