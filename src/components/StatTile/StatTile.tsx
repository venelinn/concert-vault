import styles from "./StatTile.module.scss"

type StatTileProps = {
  label: string
  value: string
  /** Small line under the value, for example "of 345". */
  detail?: string
}

// A headline number (dataviz: a single figure is a stat tile, not a chart).
export function StatTile({ label, value, detail }: StatTileProps) {
  return (
    <div className={styles.tile}>
      <dt className={styles.tile__label}>{label}</dt>
      <dd className={styles.tile__value}>{value}</dd>
      {detail && <dd className={styles.tile__detail}>{detail}</dd>}
    </div>
  )
}
