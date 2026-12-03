import Link from "next/link"
import { useTranslations } from "next-intl"
import { artistKey } from "@/lib/duplicates/keys"
import styles from "./Performers.module.scss"

type PerformersProps = {
  names: string[]
  /** Band page slug by artist key, for performers that are bands in the catalog. */
  bandSlugs: Record<string, string>
}

// Who played at a multi-artist event, as pills under the concert title; bands in the catalog link to
// their page.
export function Performers({ names, bandSlugs }: PerformersProps) {
  const t = useTranslations("Concert")
  if (names.length === 0) return null
  return (
    <ul className={styles.performers} aria-label={t("performers")}>
      {names.map((name) => {
        const slug = bandSlugs[artistKey(name) ?? ""]
        return (
          <li key={name}>
            {slug ? (
              <Link href={`/artists/${slug}`} className={styles.performers__item}>
                {name}
              </Link>
            ) : (
              <span className={styles.performers__item}>{name}</span>
            )}
          </li>
        )
      })}
    </ul>
  )
}
