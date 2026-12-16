import type { LucideIcon } from "lucide-react"
import type { ReactNode } from "react"
import { Heading } from "@/components/ui/Heading"
import { cx } from "@/lib/cx"
import styles from "./SettingsGroup.module.scss"

type SettingsGroupProps = {
  id: string
  icon: LucideIcon
  title: string
  description?: ReactNode
  /** Muted colour (1–6), matching the area's entry in the Settings menu. */
  tone?: 1 | 2 | 3 | 4 | 5 | 6
  /** Work waiting for the owner (e.g. chapters to fix): the card turns red-ish to stand out. */
  attention?: boolean
  children: ReactNode
}

// One area of Settings as a card: a tinted icon (the same muted colour as its menu entry), a title, one line on what it's for, then rows split by dividers.
export function SettingsGroup({ id, icon: Icon, title, description, tone = 1, attention = false, children }: SettingsGroupProps) {
  return (
    <section id={id} className={cx(styles.group, styles[`group--tone-${tone}`])} data-attention={String(attention)} aria-labelledby={`${id}-title`}>
      <header className={styles.group__header}>
        <span className={styles.group__icon} aria-hidden="true">
          <Icon />
        </span>
        <div className={styles.group__heading}>
          <Heading as="h2" size="h3" id={`${id}-title`}>
            {title}
          </Heading>
          {description && <p className={styles.group__description}>{description}</p>}
        </div>
      </header>
      <div className={styles.group__body}>{children}</div>
    </section>
  )
}

type SettingsRowProps = {
  label?: ReactNode
  description?: ReactNode
  /** The control(s): beside the text on wide screens, under it on narrow ones. */
  control?: ReactNode
  /** Extra content under the row, full width (progress, messages, lists). */
  children?: ReactNode
}

export function SettingsRow({ label, description, control, children }: SettingsRowProps) {
  return (
    <div className={styles.row}>
      {(label || description) && (
        <div className={styles.row__text}>
          {label && <p className={styles.row__label}>{label}</p>}
          {description && <p className={styles.row__description}>{description}</p>}
        </div>
      )}
      {control && <div className={styles.row__control}>{control}</div>}
      {children && <div className={styles.row__extra}>{children}</div>}
    </div>
  )
}
