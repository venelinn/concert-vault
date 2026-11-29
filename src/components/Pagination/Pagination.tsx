import { ChevronLeft, ChevronRight } from "lucide-react"
import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/Button"
import styles from "./Pagination.module.scss"

type PaginationProps = {
  page: number
  pageCount: number
  /** Builds the href for a page, keeping all other URL parameters. */
  hrefFor: (page: number) => string
}

export function Pagination({ page, pageCount, hrefFor }: PaginationProps) {
  const t = useTranslations("Pagination")
  if (pageCount <= 1) return null
  return (
    <nav className={styles.pagination} aria-label={t("label")}>
      {page > 1 && <Button icon={ChevronLeft} label={t("previous")} variant="ghost" href={hrefFor(page - 1)} />}
      <span className={styles.pagination__status} aria-current="page">
        {t("status", { page, pageCount })}
      </span>
      {page < pageCount && <Button iconAfter={ChevronRight} label={t("next")} variant="ghost" href={hrefFor(page + 1)} />}
    </nav>
  )
}
