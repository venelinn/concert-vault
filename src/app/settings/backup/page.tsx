import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"
import { BackupPanel } from "@/components/BackupPanel"
import { Heading } from "@/components/ui/Heading"
import { EDITING_ENABLED } from "@/lib/edit-mode"
import styles from "../settings.module.scss"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("SettingsNav")
  return { title: t("item.backup") }
}

export default async function BackupSettingsPage() {
  const t = await getTranslations("SettingsNav")
  return (
    <div className={styles.settings__page}>
      <header className={styles.settings__header}>
        <Heading as="h1" size="h1">
          {t("item.backup")}
        </Heading>
        <p className={styles.settings__lead}>{t("lead.backup")}</p>
      </header>
      <BackupPanel canImport={EDITING_ENABLED} />
    </div>
  )
}
