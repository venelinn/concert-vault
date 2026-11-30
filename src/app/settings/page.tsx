import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"
import { getPublicSettings } from "@/actions/online"
import { getPublishStatus } from "@/actions/publish"
import { BackupPanel } from "@/components/BackupPanel"
import { PublishPanel } from "@/components/PublishPanel"
import { EDITING_ENABLED } from "@/lib/edit-mode"
import { SettingsView } from "@/components/SettingsView"
import { onlineJobStatus } from "@/lib/online/fetch"
import styles from "../page.module.scss"

export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Settings")
  return { title: t("title") }
}

export default async function SettingsPage() {
  return (
    <div className={styles.page}>
      <SettingsView settings={await getPublicSettings()} job={onlineJobStatus()} />
      <BackupPanel canImport={EDITING_ENABLED} />
      <PublishPanel initial={await getPublishStatus()} />
    </div>
  )
}
