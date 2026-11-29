import type { ReactNode } from "react"
import { cx } from "@/lib/cx"
import styles from "./Heading.module.scss"

type HeadingProps = {
  as?: "h1" | "h2" | "h3" | "h4" | "h5" | "div"
  size?: "hero" | "h1" | "h2" | "h3" | "h4" | "h5"
  id?: string
  className?: string
  tabIndex?: number
  isHidden?: boolean
  children: ReactNode
}

export function Heading({ as: Tag = "h2", size = "h2", id, className, tabIndex, isHidden, children }: HeadingProps) {
  return (
    <Tag
      id={id}
      tabIndex={tabIndex}
      className={cx(styles.heading, styles[`heading--${size}`], isHidden && styles["heading--hidden"], className)}
    >
      {children}
    </Tag>
  )
}
