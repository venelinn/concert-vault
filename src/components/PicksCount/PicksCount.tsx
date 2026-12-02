"use client"

import { ListChecks } from "lucide-react"
import Link from "next/link"
import { useTranslations } from "next-intl"
import { usePicks } from "@/components/PickButton"
import styles from "./PicksCount.module.scss"

// Top-bar link to My picks with the number picked (published copy only, spec 004).
export function PicksCount() {
  const t = useTranslations("Picks")
  const count = usePicks().length
  return (
    <Link href="/picks" className={styles["picks-count"]} aria-label={t("countLabel", { count })}>
      <ListChecks className={styles["picks-count__icon"]} aria-hidden="true" />
      <span className={styles["picks-count__label"]}>{t("title")}</span>
      {count > 0 && <span className={styles["picks-count__badge"]}>{count}</span>}
    </Link>
  )
}
