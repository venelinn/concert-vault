import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"
import { getPublicSettings } from "@/actions/online"
import { SettingsView } from "@/components/SettingsView"
import { Heading } from "@/components/ui/Heading"
import { onlineJobStatus } from "@/lib/online/fetch"
import styles from "../settings.module.scss"

export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("SettingsNav")
  return { title: t("item.online") }
}

export default async function OnlineSettingsPage() {
  const t = await getTranslations("SettingsNav")
  return (
    <div className={styles.settings__page}>
      <header className={styles.settings__header}>
        <Heading as="h1" size="h1">
          {t("item.online")}
        </Heading>
        <p className={styles.settings__lead}>{t("lead.online")}</p>
      </header>
      <SettingsView settings={await getPublicSettings()} job={onlineJobStatus()} />
    </div>
  )
}
