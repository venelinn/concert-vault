import type { LucideIcon } from "lucide-react"
import styles from "./StatTile.module.scss"

type StatTileProps = {
  label: string
  value: string
  /** Small line under the value, for example "603 files". */
  detail?: string
  icon?: LucideIcon
}

// A headline number (dataviz: a single figure is a stat tile, not a chart).
export function StatTile({ label, value, detail, icon: Icon }: StatTileProps) {
  return (
    <div className={styles.tile}>
      <dt className={styles.tile__label}>
        {Icon && <Icon className={styles.tile__icon} aria-hidden="true" />}
        {label}
      </dt>
      <dd className={styles.tile__value}>{value}</dd>
      {detail && <dd className={styles.tile__detail}>{detail}</dd>}
    </div>
  )
}
