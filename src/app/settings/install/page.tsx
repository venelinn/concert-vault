import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"
import { Guide } from "@/components/Guide"
import styles from "../settings.module.scss"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("SettingsNav")
  return { title: t("item.install") }
}

// The setup guide inside the Mac app (the published site has the same guide at /guide).
export default function InstallSettingsPage() {
  return (
    <div className={styles.settings__page}>
      <Guide />
    </div>
  )
}
