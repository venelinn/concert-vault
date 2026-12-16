import { cookies } from "next/headers"
import type { ReactNode } from "react"
import { SETTINGS_NAV_COOKIE, SettingsNav } from "@/components/SettingsNav"
import { reviewCount } from "@/lib/db/chapter-review"
import { getDb } from "@/lib/db/connection"
import page from "../page.module.scss"
import styles from "./settings.module.scss"

// Settings area: a menu of its pages (Library: Sources, Stats · Data: covers & band info, backup,
// publish) beside the current page. Each page keeps its own h1.
export default async function SettingsLayout({ children }: { children: ReactNode }) {
  // The owner's last choice for the menu (wide or icons only), so the page arrives in that state.
  const saved = (await cookies()).get(SETTINGS_NAV_COOKIE)?.value
  return (
    <div className={page.page}>
      <div className={styles.settings}>
        <SettingsNav initialCollapsed={saved === "1" ? true : saved === "0" ? false : null} reviews={reviewCount(getDb())} />
        <div className={styles.settings__content}>{children}</div>
      </div>
    </div>
  )
}
