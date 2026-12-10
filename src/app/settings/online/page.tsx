import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"
import { getPublicSettings } from "@/actions/online"
import { BackdropQuality } from "@/components/BackdropQuality"
import { SettingsView } from "@/components/SettingsView"
import { Heading } from "@/components/ui/Heading"
import { checkBackdrops } from "@/lib/artwork/backdrop-check"
import { listBands } from "@/lib/db/bands"
import { getDb } from "@/lib/db/connection"
import { getSettings } from "@/lib/db/settings"
import { EDITING_ENABLED } from "@/lib/edit-mode"
import { onlineJobStatus } from "@/lib/online/fetch"
import { backdropReport } from "@/lib/stats/backdrops"
import styles from "../settings.module.scss"

export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("SettingsNav")
  return { title: t("item.online") }
}

export default async function OnlineSettingsPage() {
  const t = await getTranslations("SettingsNav")
  const db = getDb()
  // Backdrop quality (spec 009). Editing builds measure images not measured yet; read-only builds grade what's stored.
  const names = new Map(listBands(db).map((b) => [b.artistKey, { name: b.name, slug: b.slug }]))
  let report = backdropReport(db, names)
  if (EDITING_ENABLED && (await checkBackdrops(db, report.inUse)) > 0) report = backdropReport(db, names)
  return (
    <div className={styles.settings__page}>
      <header className={styles.settings__header}>
        <Heading as="h1" size="h1">
          {t("item.online")}
        </Heading>
        <p className={styles.settings__lead}>{t("lead.online")}</p>
      </header>
      <SettingsView settings={await getPublicSettings()} job={onlineJobStatus()} />
      {report.total > 0 && <BackdropQuality report={report} onlineEnabled={getSettings(db).online_artwork} editable={EDITING_ENABLED} />}
    </div>
  )
}
