"use client"

import { BookOpen, Bookmark, Clapperboard, House, List, ListMusic, Settings, type LucideIcon } from "lucide-react"
import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"
import { Suspense, useEffect, useState, type ReactNode } from "react"
import { Logo } from "@/components/ui/Logo"
import styles from "./TopBar.module.scss"

// On phones the pills show only their icon (the name stays as the link's accessible name).
const NAV_ITEMS = [
  { key: "home", href: "/", icon: House },
  { key: "catalog", href: "/catalog", icon: List },
  // The catalog filtered to My list (spec 002 FR-023, same as the TV's My list tab).
  { key: "myList", href: "/catalog?list=1", icon: Bookmark },
  // TV shows and documentary films (spec 013).
  { key: "documentaries", href: "/documentaries", icon: Clapperboard },
  { key: "playlists", href: "/playlists", icon: ListMusic },
  { key: "settings", href: "/settings", icon: Settings },
  // The setup guide exists in the published copy only.
  { key: "guide", href: "/guide", icon: BookOpen },
] as const satisfies readonly { key: string; href: string; icon: LucideIcon }[]

type NavKey = (typeof NAV_ITEMS)[number]["key"]

type TopBarProps = {
  /** Right-hand slot: search, sync indicator, settings (filled by later stories). */
  actions?: ReactNode
  /** Which menu items to show (the published read-only copy has no Sources/Settings). */
  items?: readonly NavKey[]
  /** Concerts flagged on a TV for a chapters review (spec 010): a badge on Settings. */
  reviews?: number
}

// Fixed bar, transparent over the hero, blurred surface once the page scrolls (contracts/ui-screens.md).
export function TopBar({ actions, items, reviews = 0 }: TopBarProps) {
  const t = useTranslations("Nav")
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 40)
    update()
    window.addEventListener("scroll", update, { passive: true })
    return () => window.removeEventListener("scroll", update)
  }, [])

  return (
    <header className={styles.topbar} data-scrolled={String(scrolled)}>
      <Link href="/" className={styles.topbar__logo} aria-label={t("logo")}>
        <Logo />
      </Link>
      <nav aria-label={t("label")} className={styles.topbar__nav}>
        <Suspense fallback={<NavLinks items={items} reviews={reviews} list={false} />}>
          <NavLinksWithParams items={items} reviews={reviews} />
        </Suspense>
      </nav>
      <div className={styles.topbar__actions}>{actions}</div>
    </header>
  )
}

type NavLinksProps = Pick<TopBarProps, "items" | "reviews"> & {
  /** The catalog is showing My list only (`?list=1`): My list is current, not Concerts. */
  list: boolean
}

function NavLinks({ items, reviews = 0, list }: NavLinksProps) {
  const t = useTranslations("Nav")
  const pathname = usePathname()
  const isActive = (key: NavKey, href: string) => {
    if (key === "myList") return pathname === "/catalog" && list
    if (key === "catalog") return pathname.startsWith("/catalog") && !list
    if (key === "documentaries") return pathname.startsWith(href) || pathname.startsWith("/shows/")
    // My list now opens from the Playlists page (spec 013).
    if (key === "playlists") return pathname.startsWith(href) || (pathname === "/catalog" && list)
    return href === "/" ? pathname === "/" : pathname.startsWith(href)
  }
  return NAV_ITEMS.filter((item) => !items || items.includes(item.key)).map((item) => (
    <Link
      key={item.key}
      // With something flagged on a TV, Settings opens straight on the list.
      href={item.key === "settings" && reviews > 0 ? "/settings/flagged" : item.href}
      className={styles.topbar__pill}
      data-home={String(item.key === "home")}
      aria-current={isActive(item.key, item.href) ? "page" : undefined}
    >
      <item.icon className={styles.topbar__icon} aria-hidden="true" />
      <span className={styles.topbar__label}>{t(item.key)}</span>
      {item.key === "settings" && reviews > 0 && (
        <span className={styles.topbar__count} data-tone="alert">
          <span aria-hidden="true">{reviews}</span>
          <span className={styles.topbar__hidden}>{t("reviews", { count: reviews })}</span>
        </span>
      )}
    </Link>
  ))
}

// Reading the query needs a Suspense boundary (the published copy is prerendered).
function NavLinksWithParams(props: Omit<NavLinksProps, "list">) {
  const list = useSearchParams().get("list") === "1"
  return <NavLinks {...props} list={list} />
}
