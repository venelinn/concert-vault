import Link from "next/link"
import { LoaderCircle, type LucideIcon } from "lucide-react"
import type { ButtonHTMLAttributes, ReactNode } from "react"
import { cx } from "@/lib/cx"
import styles from "./Button.module.scss"

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "overlay" | "dark" | "outline" | "accent" | "tinted" | "success"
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
  /** With `href`: a file download (plain link, no client-side navigation); a string names the saved file. */
  download?: boolean | string
  isRounded?: boolean
  full?: boolean
  /** Work in progress: a spinner replaces the icon, the button is disabled and marked busy. */
  loading?: boolean
  className?: string
} & Pick<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "id" | "type" | "onClick" | "disabled" | "name" | "value" | "autoFocus" | "form" | "aria-describedby" | "aria-pressed" | "aria-expanded" | "aria-controls"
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
  loading,
  className,
  type = "button",
  disabled,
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
      {loading ? (
        <LoaderCircle className={cx(styles.button__icon, styles.button__spinner)} aria-hidden="true" />
      ) : (
        Icon && <Icon className={styles.button__icon} aria-hidden="true" />
      )}
      {label && <span className={styles.button__label}>{label}</span>}
      {IconAfter && <IconAfter className={styles.button__icon} aria-hidden="true" />}
    </>
  )

  if (href && download) {
    return (
      <a href={href} download={typeof download === "string" ? download : true} className={classes} aria-label={ariaLabel}>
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
    <button type={type} className={classes} aria-label={ariaLabel} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {content}
    </button>
  )
}
