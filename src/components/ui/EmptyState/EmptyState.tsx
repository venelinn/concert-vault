import type { LucideIcon } from "lucide-react"
import type { ReactNode } from "react"
import { cx } from "@/lib/cx"
import { Button, type ButtonVariant } from "../Button"
import { Heading } from "../Heading"
import styles from "./EmptyState.module.scss"

type EmptyStateAction = {
  label: string
  href?: string
  onClick?: () => void
  icon?: LucideIcon
  variant?: ButtonVariant
}

type EmptyStateProps = {
  icon: LucideIcon
  title: ReactNode
  description?: ReactNode
  action?: EmptyStateAction
  bordered?: boolean
  headingLevel?: "h1" | "h2" | "h3"
}

export function EmptyState({ icon: Icon, title, description, action, bordered, headingLevel = "h2" }: EmptyStateProps) {
  return (
    <div className={cx(styles.empty, bordered && styles["empty--bordered"])}>
      <Icon className={styles.empty__icon} aria-hidden="true" />
      <Heading as={headingLevel} size="h3">
        {title}
      </Heading>
      {description && <p className={styles.empty__description}>{description}</p>}
      {action && (
        <Button
          label={action.label}
          href={action.href}
          onClick={action.onClick}
          icon={action.icon}
          variant={action.variant ?? "secondary"}
        />
      )}
    </div>
  )
}
