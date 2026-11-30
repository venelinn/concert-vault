import { useTranslations } from "next-intl"
import styles from "./SkipLink.module.scss"

// First focusable element on every page: jumps past the top bar to the main content (WCAG 2.4.1).
export function SkipLink() {
  const t = useTranslations("Nav")
  return (
    <a href="#content" className={styles.skip}>
      {t("skip")}
    </a>
  )
}
