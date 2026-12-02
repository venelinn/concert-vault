import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"
import { TvCatalog } from "@/components/TvCatalog"
import { TvSettings } from "@/components/TvSettings"
import { Heading } from "@/components/ui/Heading"
import { getDb } from "@/lib/db/connection"
import { getSettings } from "@/lib/db/settings"
import { lanAddresses } from "@/lib/tv/addresses"
import { currentPairingCode, listDevices } from "@/lib/tv/auth"
import { publishStatus } from "@/lib/tvsync/loop"
import { readMounts } from "@/lib/tvsync/nas-paths"
import styles from "../settings.module.scss"

export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("SettingsNav")
  return { title: t("item.tv") }
}

export default async function TvSettingsPage() {
  const t = await getTranslations("SettingsNav")
  const db = getDb()
  // Set by server.ts (`pnpm start` / `pnpm dev:tv`); plain `next dev` listens on this Mac only.
  const port = Number(process.env.CONCERT_VAULT_LAN_PORT) || null
  const settings = getSettings(db)
  const shares = (await readMounts()).filter((m) => m.mountPoint.startsWith("/Volumes/")).map((m) => m.mountPoint)
  return (
    <div className={styles.settings__page}>
      <header className={styles.settings__header}>
        <Heading as="h1" size="h1">
          {t("item.tv")}
        </Heading>
        <p className={styles.settings__lead}>{t("lead.tv")}</p>
      </header>
      <TvSettings
        access={settings.tv_access}
        addresses={port ? lanAddresses(port) : []}
        reachable={port !== null}
        code={currentPairingCode()}
        devices={listDevices(db)}
      />
      <TvCatalog folder={settings.nas_sync_folder} enabled={settings.nas_publish} status={publishStatus()} shares={shares} />
    </div>
  )
}
