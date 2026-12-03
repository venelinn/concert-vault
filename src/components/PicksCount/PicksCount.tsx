"use client"

import { ListChecks } from "lucide-react"
import Link from "next/link"
import { useTranslations } from "next-intl"
import { usePicks } from "@/components/PickButton"
import { formatSize, totalBytes } from "@/lib/picks/picks"
import styles from "./PicksCount.module.scss"

// Top-bar link to My picks with the number picked and their total size (published copy only, spec 004).
export function PicksCount() {
  const t = useTranslations("Picks")
  const picks = usePicks()
  const count = picks.length
  const total = totalBytes(picks)
  return (
    <Link href="/picks" className={styles["picks-count"]} aria-label={count > 0 && total > 0 ? t("countSizeLabel", { count, total: formatSize(total) }) : t("countLabel", { count })}>
      <ListChecks className={styles["picks-count__icon"]} aria-hidden="true" />
      <span className={styles["picks-count__label"]}>{t("title")}</span>
      {count > 0 && <span className={styles["picks-count__badge"]}>{count}</span>}
      {count > 0 && total > 0 && <span className={styles["picks-count__size"]}>{formatSize(total)}</span>}
    </Link>
  )
}
