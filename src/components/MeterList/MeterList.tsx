import Link from "next/link"
import { Check, ChevronRight, CircleAlert, Sparkles, type LucideIcon } from "lucide-react"
import { useId } from "react"
import styles from "./MeterList.module.scss"

export type MeterItem = {
  key: string
  icon: LucideIcon
  label: string
  /** Optional one-line explanation under the name. */
  hint?: string
  value: number
  max: number
  /** Formatted figure, for example "192 of 401 · 48%". */
  display: string
  /** What to do about the gap; omitted when nothing is missing. */
  action?: { href: string; label: string; ariaLabel: string }
  /** Shown instead of the action when nothing is missing, for example "All set". */
  doneLabel: string
  /** Suggested fixes for the gap, under the figure (Stats → Suggested details). */
  suggest?: { href: string; label: string }
}

type MeterListProps = { items: MeterItem[] }

// Meter list (dataviz → several ratios, one per named row, bars aligned). Each row says plainly how many
// concerts have the detail and links to the ones that don't. Status is never colour alone: icon + words.
// The bar's colour follows how complete the row is (red → amber → green).
export function MeterList({ items }: MeterListProps) {
  const id = useId()
  return (
    <ul className={styles.meters}>
      {items.map((item, index) => {
        const labelId = `${id}-${index}`
        const Icon = item.icon
        return (
          <li key={item.key} className={styles.meters__row} data-percent={item.max ? Math.floor((item.value / item.max) * 100) : 0}>
            <span className={styles.meters__icon} aria-hidden="true">
              <Icon />
            </span>
            <div className={styles.meters__text}>
              <span id={labelId} className={styles.meters__label}>
                {item.label}
              </span>
              {item.hint && <span className={styles.meters__hint}>{item.hint}</span>}
            </div>
            <div className={styles.meters__measure}>
              <progress className={styles.meters__bar} max={item.max} value={item.value} aria-labelledby={labelId} aria-valuetext={item.display} />
              <span className={styles.meters__figure}>
                {item.display}
                {item.suggest && (
                  <>
                    {" · "}
                    <Link href={item.suggest.href} className={styles.meters__suggest}>
                      <Sparkles className={styles["meters__status-icon"]} aria-hidden="true" />
                      {item.suggest.label}
                    </Link>
                  </>
                )}
              </span>
            </div>
            {item.action ? (
              <Link href={item.action.href} className={`${styles.meters__status} ${styles["meters__status--todo"]}`} aria-label={item.action.ariaLabel}>
                <CircleAlert className={styles["meters__status-icon"]} aria-hidden="true" />
                {item.action.label}
                <ChevronRight className={styles["meters__status-icon"]} aria-hidden="true" />
              </Link>
            ) : (
              <span className={`${styles.meters__status} ${styles["meters__status--done"]}`}>
                <Check className={styles["meters__status-icon"]} aria-hidden="true" />
                {item.doneLabel}
              </span>
            )}
          </li>
        )
      })}
    </ul>
  )
}
