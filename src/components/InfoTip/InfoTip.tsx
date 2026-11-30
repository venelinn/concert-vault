import { Info } from "lucide-react"
import { useId, type ReactNode } from "react"
import styles from "./InfoTip.module.scss"

type InfoTipProps = {
  /** Accessible name of the button, for example "About picture quality". */
  label: string
  children: ReactNode
}

// A small "i" that opens a short explanation (popover playground): a native popover, so the browser
// opens, closes and light-dismisses it with no JavaScript, placed next to the button with anchor
// positioning where supported. Without the Popover API the button is hidden and the text simply shows
// inline, so nothing is lost.
export function InfoTip({ label, children }: InfoTipProps) {
  const id = useId()
  return (
    <span className={styles.info}>
      <button type="button" className={styles.info__button} popoverTarget={id} aria-label={label}>
        <Info aria-hidden="true" />
      </button>
      <span id={id} popover="auto" className={styles.info__popover}>
        {children}
      </span>
    </span>
  )
}
