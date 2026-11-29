import { cx } from "@/lib/cx"
import styles from "./Skeleton.module.scss"

type SkeletonProps = { shape?: "poster" | "line" | "block"; className?: string }

export function Skeleton({ shape = "block", className }: SkeletonProps) {
  return <span aria-hidden="true" className={cx(styles.skeleton, styles[`skeleton--${shape}`], className)} />
}
