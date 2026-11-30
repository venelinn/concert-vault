import Link from "next/link"
import type { LucideIcon } from "lucide-react"
import type { ButtonHTMLAttributes, ReactNode } from "react"
import { cx } from "@/lib/cx"
import styles from "./Button.module.scss"

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "overlay"
export type ButtonSize = "sm" | "md" | "lg"

type ButtonProps = {
  label?: ReactNode
  /** Accessible name for icon-only buttons. */
  ariaLabel?: string
  variant?: ButtonVariant
  size?: ButtonSize
  icon?: LucideIcon
  iconAfter?: LucideIcon
  href?: string
  /** With `href`: a file download (plain link, no client-side navigation). */
  download?: boolean
  isRounded?: boolean
  full?: boolean
  className?: string
} & Pick<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "type" | "onClick" | "disabled" | "name" | "value" | "autoFocus" | "form" | "aria-describedby" | "aria-pressed"
>

export function Button({
  label,
  ariaLabel,
  variant = "secondary",
  size = "md",
  icon: Icon,
  iconAfter: IconAfter,
  href,
  download,
  isRounded,
  full,
  className,
  type = "button",
  ...rest
}: ButtonProps) {
  const classes = cx(
    styles.button,
    styles[`button--${variant}`],
    styles[`button--${size}`],
    !label && styles["button--icon-only"],
    isRounded && styles["button--rounded"],
    full && styles["button--full"],
    className,
  )
  const content = (
    <>
      {Icon && <Icon className={styles.button__icon} aria-hidden="true" />}
      {label && <span className={styles.button__label}>{label}</span>}
      {IconAfter && <IconAfter className={styles.button__icon} aria-hidden="true" />}
    </>
  )

  if (href && download) {
    return (
      <a href={href} download className={classes} aria-label={ariaLabel}>
        {content}
      </a>
    )
  }

  if (href) {
    return (
      <Link href={href} className={classes} aria-label={ariaLabel}>
        {content}
      </Link>
    )
  }

  return (
    <button type={type} className={classes} aria-label={ariaLabel} {...rest}>
      {content}
    </button>
  )
}
