import type { ReactNode } from "react"
import { SettingsNav } from "@/components/SettingsNav"
import page from "../page.module.scss"
import styles from "./settings.module.scss"

// Settings area: a menu of its pages (Library: Sources, Stats · Data: covers & band info, backup,
// publish) beside the current page. Each page keeps its own h1.
export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <div className={page.page}>
      <div className={styles.settings}>
        <SettingsNav />
        <div className={styles.settings__content}>{children}</div>
      </div>
    </div>
  )
}
