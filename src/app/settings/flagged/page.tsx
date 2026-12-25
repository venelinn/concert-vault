import type { Metadata } from "next"
import { Flag } from "lucide-react"
import { getTranslations } from "next-intl/server"
import { ChapterReviews } from "@/components/ChapterReviews"
import { SettingsGroup, SettingsRow } from "@/components/SettingsGroup"
import { Heading } from "@/components/ui/Heading"
import { reviewQueue } from "@/lib/db/chapter-review"
import { getDb } from "@/lib/db/connection"
import { EDITING_ENABLED } from "@/lib/edit-mode"
import styles from "../settings.module.scss"

export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("SettingsNav")
  return { title: t("item.flagged") }
}

// Settings → Flagged on TV (spec 010): what the owner flagged while watching, and why. Owner viewing
// data, so it shows (and Dismiss works) in production too; Fix chapters needs the editing build.
export default async function FlaggedSettingsPage() {
  const t = await getTranslations("SettingsNav")
  const tc = await getTranslations("Chapters")
  const reviews = reviewQueue(getDb())
  return (
    <div className={styles.settings__page}>
      <header className={styles.settings__header}>
        <Heading as="h1" size="h1">
          {t("item.flagged")}
        </Heading>
        <p className={styles.settings__lead}>{t("lead.flagged")}</p>
      </header>
      <SettingsGroup id="flagged" icon={Flag} title={tc("review.title", { count: reviews.length })} description={tc("review.description")} tone={5} attention={reviews.length > 0}>
        <SettingsRow>{reviews.length > 0 ? <ChapterReviews items={reviews} canFix={EDITING_ENABLED} /> : <p>{tc("review.empty")}</p>}</SettingsRow>
      </SettingsGroup>
    </div>
  )
}
