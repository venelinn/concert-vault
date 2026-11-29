import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react"
import { cx } from "@/lib/cx"
import styles from "./Field.module.scss"

type FieldChrome = {
  id: string
  label?: ReactNode
  hint?: ReactNode
  error?: ReactNode
  full?: boolean
  className?: string
}

function Frame({ id, label, hint, error, full, className, children }: FieldChrome & { children: ReactNode }) {
  return (
    <div className={cx(styles.field, full && styles["field--full"], className)}>
      {label && (
        <label htmlFor={id} className={styles.field__label}>
          {label}
        </label>
      )}
      {children}
      {hint && !error && (
        <span id={`${id}-hint`} className={styles.field__hint}>
          {hint}
        </span>
      )}
      {error && (
        <span id={`${id}-error`} className={styles.field__error} role="alert">
          {error}
        </span>
      )}
    </div>
  )
}

function describedBy(id: string, hint: ReactNode, error: ReactNode): string | undefined {
  if (error) return `${id}-error`
  if (hint) return `${id}-hint`
  return undefined
}

type InputProps = FieldChrome & Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "className">

export function Input({ id, label, hint, error, full, className, ...rest }: InputProps) {
  return (
    <Frame id={id} label={label} hint={hint} error={error} full={full} className={className}>
      <input
        id={id}
        className={styles.field__control}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        {...rest}
      />
    </Frame>
  )
}

type SelectProps = FieldChrome & Omit<SelectHTMLAttributes<HTMLSelectElement>, "id" | "className">

export function Select({ id, label, hint, error, full, className, children, ...rest }: SelectProps) {
  return (
    <Frame id={id} label={label} hint={hint} error={error} full={full} className={className}>
      <select
        id={id}
        className={styles.field__control}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        {...rest}
      >
        {children}
      </select>
    </Frame>
  )
}

type TextareaProps = FieldChrome & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "id" | "className">

export function Textarea({ id, label, hint, error, full, className, ...rest }: TextareaProps) {
  return (
    <Frame id={id} label={label} hint={hint} error={error} full={full} className={className}>
      <textarea
        id={id}
        className={cx(styles.field__control, styles.field__textarea)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        {...rest}
      />
    </Frame>
  )
}
