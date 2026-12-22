import { EyeOff } from "lucide-react"
import Link from "next/link"
import { useTranslations } from "next-intl"
import styles from "./IgnoredNote.module.scss"

type IgnoredNoteProps = {
  count: number
  /** The list shows the ignored ones. */
  showing: boolean
  /** To the other list (ignored ↔ still missing). */
  href: string
}

// Above a catalog list of concerts missing a detail: how many the owner ignored, and a link to see them
// (to bring one back), or back from them.
export function IgnoredNote({ count, showing, href }: IgnoredNoteProps) {
  const t = useTranslations("Catalog.ignored")
  return (
    <p className={styles.note}>
      <EyeOff className={styles.note__icon} aria-hidden="true" />
      <span>{t(showing ? "showing" : "some", { count })}</span>
      <Link href={href} className={styles.note__link}>
        {t(showing ? "back" : "show")}
      </Link>
    </p>
  )
}
