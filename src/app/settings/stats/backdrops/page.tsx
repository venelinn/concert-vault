import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { getTranslations } from "next-intl/server"
import { BackdropQueue } from "@/components/BackdropQueue"
import { Breadcrumbs } from "@/components/ui/Breadcrumbs"
import { Heading } from "@/components/ui/Heading"
import { checkBackdrops } from "@/lib/artwork/backdrop-check"
import { listBands } from "@/lib/db/bands"
import { getDb } from "@/lib/db/connection"
import { getSettings } from "@/lib/db/settings"
import { EDITING_ENABLED } from "@/lib/edit-mode"
import { backdropReport } from "@/lib/stats/backdrops"
import page from "../../settings.module.scss"

export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Backdrops")
  return { title: t("title") }
}

// Backdrop fix queue (spec 009, Stats → Backdrop quality): concerts whose backdrop is soft, poor or
// missing, by band. Editing builds only, where they can be fixed.
export default async function BackdropsPage() {
  if (!EDITING_ENABLED) notFound()
  const t = await getTranslations("Backdrops")
  const tStats = await getTranslations("Stats")
  const db = getDb()
  const names = new Map(listBands(db).map((b) => [b.artistKey, { name: b.name, slug: b.slug }]))
  let report = backdropReport(db, names)
  if ((await checkBackdrops(db, report.inUse)) > 0) report = backdropReport(db, names)

  return (
    <div className={page.settings__page}>
      <header className={page.settings__header}>
        <Breadcrumbs label={t("breadcrumbs")} items={[{ label: tStats("title"), href: "/settings/stats" }, { label: t("title") }]} />
        <Heading as="h1" size="h1">
          {t("title")}
        </Heading>
        <p className={page.settings__lead}>{t("lead")}</p>
      </header>
      <BackdropQueue bands={report.bands} toFix={report.toFix} onlineEnabled={getSettings(db).online_artwork} />
    </div>
  )
}
