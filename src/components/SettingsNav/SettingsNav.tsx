"use client"

import { BarChart3, BookOpen, CloudDownload, Folder, Globe, HardDriveDownload, Tv, type LucideIcon } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useTranslations } from "next-intl"
import { cx } from "@/lib/cx"
import styles from "./SettingsNav.module.scss"

type Item = { key: "sources" | "stats" | "online" | "backup" | "publish" | "tv" | "install"; href: string; icon: LucideIcon; tone: 1 | 2 | 3 | 4 | 5 | 6 }

/** The Settings menu. `tone` matches each page's card colour (SettingsGroup). */
export const SETTINGS_GROUPS: { key: "library" | "data"; items: Item[] }[] = [
  {
    key: "library",
    items: [
      { key: "stats", href: "/settings/stats", icon: BarChart3, tone: 2 },
      { key: "sources", href: "/settings/sources", icon: Folder, tone: 1 },
    ],
  },
  {
    key: "data",
    items: [
      { key: "online", href: "/settings/online", icon: CloudDownload, tone: 3 },
      { key: "backup", href: "/settings/backup", icon: HardDriveDownload, tone: 4 },
      { key: "publish", href: "/settings/publish", icon: Globe, tone: 5 },
      { key: "tv", href: "/settings/tv", icon: Tv, tone: 6 },
      { key: "install", href: "/settings/install", icon: BookOpen, tone: 1 },
    ],
  },
]

// Side menu on wide screens; on narrow ones a row of chips that scrolls sideways and snaps
// (scroll-carousel playground), with the current page scrolled into view by the browser's own focus.
export function SettingsNav() {
  const t = useTranslations("SettingsNav")
  const pathname = usePathname()
  return (
    <nav aria-label={t("label")} className={styles.nav}>
      {SETTINGS_GROUPS.map((group) => (
        <div key={group.key} className={styles.nav__group}>
          <p className={styles.nav__heading} id={`settings-nav-${group.key}`}>
            {t(`group.${group.key}`)}
          </p>
          <ul className={styles.nav__list} aria-labelledby={`settings-nav-${group.key}`}>
            {group.items.map((item) => {
              const Icon = item.icon
              const current = pathname.startsWith(item.href)
              return (
                <li key={item.key} className={styles.nav__item}>
                  <Link href={item.href} className={cx(styles.nav__link, styles[`nav__link--tone-${item.tone}`])} aria-current={current ? "page" : undefined}>
                    <span className={styles.nav__icon} aria-hidden="true">
                      <Icon />
                    </span>
                    <span className={styles.nav__text}>
                      <span className={styles.nav__label}>{t(`item.${item.key}`)}</span>
                      <span className={styles.nav__hint}>{t(`hint.${item.key}`)}</span>
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </nav>
  )
}
