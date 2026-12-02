import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"
import { getPublishStatus } from "@/actions/publish"
import { PublishPanel } from "@/components/PublishPanel"
import { Heading } from "@/components/ui/Heading"
import styles from "../settings.module.scss"

export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("SettingsNav")
  return { title: t("item.publish") }
}

export default async function PublishSettingsPage() {
  const t = await getTranslations("SettingsNav")
  return (
    <div className={styles.settings__page}>
      <header className={styles.settings__header}>
        <Heading as="h1" size="h1">
          {t("item.publish")}
        </Heading>
        <p className={styles.settings__lead}>{t("lead.publish")}</p>
      </header>
      <PublishPanel initial={await getPublishStatus()} />
    </div>
  )
}
