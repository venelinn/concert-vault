import type { InputHTMLAttributes, ReactNode } from "react"
import styles from "./Switch.module.scss"

type SwitchProps = { id: string; label: ReactNode; description?: ReactNode } & Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "type" | "role">

// On/off control: a native checkbox exposed as a switch (keyboard + screen readers for free).
export function Switch({ id, label, description, ...rest }: SwitchProps) {
  return (
    <div className={styles.switch}>
      <input id={id} type="checkbox" role="switch" className={styles.switch__input} aria-describedby={description ? `${id}-desc` : undefined} {...rest} />
      <label htmlFor={id} className={styles.switch__label}>
        {label}
      </label>
      {description && (
        <p id={`${id}-desc`} className={styles.switch__description}>
          {description}
        </p>
      )}
    </div>
  )
}
