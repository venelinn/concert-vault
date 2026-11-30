import Link from "next/link"
import styles from "./BarList.module.scss"

export type BarListItem = {
  key: string
  label: string
  value: number
  /** Formatted value shown next to the label (for example "12 concerts"). */
  display: string
  /** Makes the label a link, for example to the artist; `label` here is its accessible name. */
  link?: { href: string; label: string }
}

type BarListProps = {
  items: BarListItem[]
  /** Full scale of every bar; defaults to the largest value. */
  max?: number
}

// Ranked horizontal bars, one hue, direct labels (dataviz: single series → no legend; text in text
// tokens). The text already carries every figure, so the bars are decorative for assistive tech.
export function BarList({ items, max }: BarListProps) {
  const scale = max ?? Math.max(1, ...items.map((i) => i.value))
  return (
    <ul className={styles.list}>
      {items.map((item) => (
        <li key={item.key} className={styles.list__item}>
          <div className={styles.list__header}>
            {item.link ? (
              <Link href={item.link.href} className={`${styles.list__label} ${styles["list__label--link"]}`} aria-label={`${item.link.label}, ${item.display}`}>
                {item.label}
              </Link>
            ) : (
              <span className={styles.list__label}>{item.label}</span>
            )}
            <span className={styles.list__value}>{item.display}</span>
          </div>
          <progress className={styles.list__bar} max={scale} value={item.value} aria-hidden="true" />
        </li>
      ))}
    </ul>
  )
}
