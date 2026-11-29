import { useTranslations } from "next-intl"
import { Heading } from "@/components/ui/Heading"
import styles from "./CatalogHeader.module.scss"

type CatalogHeaderProps = { total: number }

export function CatalogHeader({ total }: CatalogHeaderProps) {
  const t = useTranslations("Catalog")
  return (
    <div className={styles.header}>
      <Heading as="h1" size="h1">
        {t("title")}
      </Heading>
      <p className={styles.header__count} aria-live="polite">
        {t("count", { count: total })}
      </p>
    </div>
  )
}
