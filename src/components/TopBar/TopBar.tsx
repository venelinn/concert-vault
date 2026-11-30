"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useTranslations } from "next-intl"
import { useEffect, useState, type ReactNode } from "react"
import { Logo } from "@/components/ui/Logo"
import styles from "./TopBar.module.scss"

const NAV_ITEMS = [
  { key: "home", href: "/" },
  { key: "catalog", href: "/catalog" },
  { key: "duplicates", href: "/duplicates" },
  { key: "settings", href: "/settings" },
] as const

type NavKey = (typeof NAV_ITEMS)[number]["key"]

type TopBarProps = {
  /** Right-hand slot: search, sync indicator, settings (filled by later stories). */
  actions?: ReactNode
  /** Which menu items to show (the published read-only copy has no Sources/Settings). */
  items?: readonly NavKey[]
  /** Open duplicate groups; the Duplicates pill only shows when there are some. */
  duplicates?: number
}

// Fixed bar, transparent over the hero, blurred surface once the page scrolls (contracts/ui-screens.md).
export function TopBar({ actions, items, duplicates = 0 }: TopBarProps) {
  const t = useTranslations("Nav")
  const pathname = usePathname()
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 40)
    update()
    window.addEventListener("scroll", update, { passive: true })
    return () => window.removeEventListener("scroll", update)
  }, [])

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href))

  return (
    <header className={styles.topbar} data-scrolled={String(scrolled)}>
      <Link href="/" className={styles.topbar__logo} aria-label={t("logo")}>
        <Logo name={t("logoName")} accent={t("logoAccent")} />
      </Link>
      <nav aria-label={t("label")} className={styles.topbar__nav}>
        {NAV_ITEMS.filter((item) => (!items || items.includes(item.key)) && (item.key !== "duplicates" || duplicates > 0)).map((item) => (
          <Link
            key={item.key}
            href={item.href}
            className={styles.topbar__pill}
            aria-current={isActive(item.href) ? "page" : undefined}
          >
            {t(item.key)}
            {item.key === "duplicates" && <span className={styles.topbar__count}>{duplicates}</span>}
          </Link>
        ))}
      </nav>
      <div className={styles.topbar__actions}>{actions}</div>
    </header>
  )
}
