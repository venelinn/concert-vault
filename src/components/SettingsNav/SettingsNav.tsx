"use client"

import { BarChart3, BookOpen, CloudDownload, Flag, Folder, Globe, HardDriveDownload, Library, ListMusic, PanelLeftClose, PanelLeftOpen, Tv, type LucideIcon } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useTranslations } from "next-intl"
import { useState, useSyncExternalStore } from "react"
import { cx } from "@/lib/cx"
import { SETTINGS_NAV_COOKIE } from "./cookie"
import styles from "./SettingsNav.module.scss"

type Item = { key: "sources" | "stats" | "flagged" | "chapters" | "collections" | "online" | "backup" | "publish" | "tv" | "install"; href: string; icon: LucideIcon; tone: 1 | 2 | 3 | 4 | 5 | 6 }

/** The Settings menu. `tone` matches each page's card colour (SettingsGroup). */
export const SETTINGS_GROUPS: { key: "library" | "data"; items: Item[] }[] = [
  {
    key: "library",
    items: [
      { key: "stats", href: "/settings/stats", icon: BarChart3, tone: 2 },
      { key: "sources", href: "/settings/sources", icon: Folder, tone: 1 },
      { key: "flagged", href: "/settings/flagged", icon: Flag, tone: 5 },
      { key: "chapters", href: "/settings/chapters", icon: ListMusic, tone: 3 },
      { key: "collections", href: "/settings/collections", icon: Library, tone: 4 },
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

// Pages that need the room (the Chapters list): on a laptop-sized window the menu starts as icons.
const ROOMY_PAGES = ["/settings/chapters"]
const LAPTOP = "(width < 100rem)" // the same limit as "auto" in the stylesheet

function onLaptop(change: () => void) {
  const query = window.matchMedia(LAPTOP)
  query.addEventListener("change", change)
  return () => query.removeEventListener("change", change)
}

type SettingsNavProps = {
  initialCollapsed: boolean | null
  /** Concerts flagged on a TV (spec 010): a count on Flagged. */
  reviews?: number
}

// Side menu on wide screens, which can shrink to a column of icons; on narrow screens a row of chips
// that scrolls sideways and snaps (scroll-carousel playground), with the current page scrolled into
// view by the browser's own focus.
export function SettingsNav({ initialCollapsed, reviews = 0 }: SettingsNavProps) {
  const t = useTranslations("SettingsNav")
  const pathname = usePathname()
  const laptop = useSyncExternalStore(onLaptop, () => window.matchMedia(LAPTOP).matches, () => false)
  const [choice, setChoice] = useState(initialCollapsed)
  // A change made on a roomy page holds for that page; arriving there again starts from "auto".
  const [here, setHere] = useState<{ path: string; collapsed: boolean } | null>(null)
  const roomy = ROOMY_PAGES.some((path) => pathname.startsWith(path))
  const onThisPage = here?.path === pathname ? here.collapsed : null
  // "auto" is decided by the stylesheet (window width), so the page doesn't jump after loading.
  const mode: boolean | "auto" = roomy ? (onThisPage ?? (choice === true ? true : "auto")) : (choice ?? false)
  const collapsed = mode === "auto" ? laptop : mode

  const toggle = () => {
    const next = !collapsed
    setChoice(next)
    setHere({ path: pathname, collapsed: next })
    document.cookie = `${SETTINGS_NAV_COOKIE}=${next ? 1 : 0}; path=/settings; max-age=31536000; samesite=lax`
  }
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose

  return (
    <nav aria-label={t("label")} className={styles.nav} data-collapsed={String(mode)}>
      {SETTINGS_GROUPS.map((group) => (
        <div key={group.key} className={styles.nav__group}>
          <p className={styles.nav__heading} id={`settings-nav-${group.key}`}>
            {t(`group.${group.key}`)}
          </p>
          <ul className={styles.nav__list} aria-labelledby={`settings-nav-${group.key}`}>
            {group.items.map((item) => {
              const Icon = item.icon
              const current = pathname.startsWith(item.href)
              const count = item.key === "flagged" ? reviews : 0
              const name = count > 0 ? `${t(`item.${item.key}`)}, ${t("reviews", { count })}` : t(`item.${item.key}`)
              return (
                <li key={item.key} className={styles.nav__item}>
                  <Link
                    href={item.href}
                    className={cx(styles.nav__link, styles[`nav__link--tone-${item.tone}`])}
                    aria-current={current ? "page" : undefined}
                    // As icons only, the name is the tooltip and the accessible name.
                    title={collapsed ? name : undefined}
                    aria-label={collapsed ? name : undefined}
                  >
                    <span className={styles.nav__icon} aria-hidden="true">
                      <Icon />
                      {count > 0 && <span className={styles.nav__badge}>{count}</span>}
                    </span>
                    <span className={styles.nav__text}>
                      <span className={styles.nav__label}>
                        {t(`item.${item.key}`)}
                        {count > 0 && <span className={styles.nav__hidden}>, {t("reviews", { count })}</span>}
                      </span>
                      <span className={styles.nav__hint}>{t(`hint.${item.key}`)}</span>
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
      <button type="button" className={styles.nav__toggle} aria-expanded={!collapsed} onClick={toggle} title={collapsed ? t("expand") : undefined} aria-label={collapsed ? t("expand") : undefined}>
        <span className={styles.nav__icon} aria-hidden="true">
          <ToggleIcon />
        </span>
        <span className={styles.nav__text}>
          <span className={styles.nav__label}>{t("collapse")}</span>
        </span>
      </button>
    </nav>
  )
}
