import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"
import { getSources } from "@/actions/sources"
import { OfflineBanner } from "@/components/OfflineBanner"
import { SourcesManager } from "@/components/SourcesManager"
import { getDb } from "@/lib/db/connection"
import { getLatestSyncStatus } from "@/lib/scan/runner"
import styles from "../settings.module.scss"

export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Sources")
  return { title: t("title") }
}

export default async function SourcesPage() {
  const sources = await getSources()
  const status = getLatestSyncStatus(getDb())
  return (
    <div className={styles.settings__page}>
      <OfflineBanner names={sources.filter((s) => !s.online).map((s) => s.name)} />
      <SourcesManager sources={sources} status={status} />
    </div>
  )
}
