import Link from "next/link"
import { useId } from "react"
import styles from "./BarList.module.scss"

export type BarListItem = {
  key: string
  label: string
  value: number
  /** Formatted value shown next to the label (for example "312 of 345"). */
  display: string
  /** Optional link under the bar, for example to the concerts that are missing this detail. */
  link?: { href: string; label: string }
}

type BarListProps = {
  items: BarListItem[]
  /** Full scale of every bar; defaults to the largest value. */
  max?: number
  /** "measure": each bar is announced as a value of `max`; "breakdown": the text already says it all. */
  variant?: "measure" | "breakdown"
}

// One-series horizontal bars with direct labels (dataviz: single series → no legend; text in text tokens).
export function BarList({ items, max, variant = "breakdown" }: BarListProps) {
  const id = useId()
  const scale = max ?? Math.max(1, ...items.map((i) => i.value))
  return (
    <ul className={styles.list}>
      {items.map((item, index) => {
        const labelId = `${id}-${index}`
        return (
          <li key={item.key} className={styles.list__item}>
            <div className={styles.list__header}>
              <span id={labelId} className={styles.list__label}>
                {item.label}
              </span>
              <span className={styles.list__value}>{item.display}</span>
            </div>
            {variant === "measure" ? (
              <progress className={styles.list__bar} max={scale} value={item.value} aria-labelledby={labelId} aria-valuetext={item.display} />
            ) : (
              <progress className={styles.list__bar} max={scale} value={item.value} aria-hidden="true" />
            )}
            {item.link && (
              <Link href={item.link.href} className={styles.list__link}>
                {item.link.label}
              </Link>
            )}
          </li>
        )
      })}
    </ul>
  )
}
