import type { ReactNode } from "react"
import { cx } from "@/lib/cx"
import { Heading } from "../Heading"
import styles from "./Section.module.scss"

type SectionProps = {
  id: string
  title?: ReactNode
  actions?: ReactNode
  className?: string
  children: ReactNode
}

export function Section({ id, title, actions, className, children }: SectionProps) {
  return (
    <section className={cx(styles.section, className)} aria-labelledby={title ? `${id}-title` : undefined}>
      {(title || actions) && (
        <div className={styles.section__header}>
          {title && (
            <Heading as="h2" size="h3" id={`${id}-title`}>
              {title}
            </Heading>
          )}
          {actions && <div className={styles.section__actions}>{actions}</div>}
        </div>
      )}
      {children}
    </section>
  )
}
