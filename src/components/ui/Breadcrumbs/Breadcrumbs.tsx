import Link from "next/link"
import { ChevronRight } from "lucide-react"
import styles from "./Breadcrumbs.module.scss"

export type Crumb = { label: string; href?: string }

type BreadcrumbsProps = {
  /** Accessible name of the trail, e.g. "Breadcrumb". */
  label: string
  /** Outermost first; the last one is the current page (no link). */
  items: Crumb[]
}

// Where you are, and a way up each level (WAI-ARIA breadcrumb pattern: a nav, an ordered list, the
// current page marked). One translucent pill so it stays readable over a backdrop image.
export function Breadcrumbs({ label, items }: BreadcrumbsProps) {
  return (
    <nav aria-label={label} className={styles.crumbs}>
      <ol className={styles.crumbs__list}>
        {items.map((item, index) => {
          const last = index === items.length - 1
          return (
            <li key={`${index}-${item.label}`} className={styles.crumbs__item}>
              {index > 0 && <ChevronRight className={styles.crumbs__separator} aria-hidden="true" />}
              {item.href && !last ? (
                <Link href={item.href} className={styles.crumbs__link}>
                  {item.label}
                </Link>
              ) : (
                <span className={styles.crumbs__current} aria-current={last ? "page" : undefined}>
                  {item.label}
                </span>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
