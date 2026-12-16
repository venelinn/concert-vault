import type { Metadata } from "next"
import { CircleAlert, CircleCheck, Flag, ListMusic, ListTodo } from "lucide-react"
import { getTranslations } from "next-intl/server"
import { ChapterReviews } from "@/components/ChapterReviews"
import { ChaptersQueue } from "@/components/ChaptersQueue"
import { SettingsGroup, SettingsRow } from "@/components/SettingsGroup"
import { Button } from "@/components/ui/Button"
import { Chip } from "@/components/ui/Chip"
import { Heading } from "@/components/ui/Heading"
import { videosWithoutSongs } from "@/lib/chapters/queue"
import { reviewQueue } from "@/lib/db/chapter-review"
import { toolInstalled } from "@/lib/chapters/tool"
import { getDb } from "@/lib/db/connection"
import { getSettings } from "@/lib/db/settings"
import { EDITING_ENABLED } from "@/lib/edit-mode"
import styles from "../settings.module.scss"

export const dynamic = "force-dynamic"

const SHOWN = 100

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("SettingsNav")
  return { title: t("item.chapters") }
}

// Settings → Chapters: is the concert-chapters app ready, and which videos still have no song list.
export default async function ChaptersSettingsPage() {
  const t = await getTranslations("SettingsNav")
  const tc = await getTranslations("Chapters")
  const db = getDb()
  const installed = await toolInstalled()
  const online = getSettings(db).online_artwork
  const queue = videosWithoutSongs(db)
  const reviews = reviewQueue(db)
  return (
    <div className={styles.settings__page}>
      <header className={styles.settings__header}>
        <Heading as="h1" size="h1">
          {t("item.chapters")}
        </Heading>
        <p className={styles.settings__lead}>{t("lead.chapters")}</p>
      </header>
      {reviews.length > 0 && (
        <SettingsGroup id="chapters-review" icon={Flag} title={tc("review.title", { count: reviews.length })} description={tc("review.description")} tone={3} attention>
          <SettingsRow>
            <ChapterReviews items={reviews} canFix={EDITING_ENABLED} />
          </SettingsRow>
        </SettingsGroup>
      )}
      <SettingsGroup id="chapters-queue" icon={ListTodo} title={tc("queue.title", { count: queue.length })} description={tc("queue.description")} tone={3} attention={queue.length > 0}>
        <SettingsRow>{queue.length > 0 && EDITING_ENABLED ? <ChaptersQueue items={queue.slice(0, SHOWN)} total={queue.length} /> : <p>{tc(queue.length > 0 ? "app.readOnly" : "queue.empty")}</p>}</SettingsRow>
      </SettingsGroup>
      <SettingsGroup id="chapters-app" icon={ListMusic} title={tc("app.title")} description={tc("app.description")} tone={3}>
        <SettingsRow
          label={tc("app.tool")}
          description={installed ? tc("app.toolReady") : tc("app.toolMissing")}
          control={
            <Chip tone={installed ? "success" : "warning"} icon={installed ? CircleCheck : CircleAlert}>
              {installed ? tc("app.ready") : tc("app.notFound")}
            </Chip>
          }
        />
        <SettingsRow
          label={tc("app.online")}
          description={tc("app.onlineDescription")}
          control={
            online ? (
              <Chip tone="success" icon={CircleCheck}>
                {tc("app.on")}
              </Chip>
            ) : (
              <Button label={tc("app.turnOn")} href="/settings/online" variant="outline" size="sm" isRounded />
            )
          }
        />
        {!EDITING_ENABLED && <SettingsRow description={tc("app.readOnly")} />}
      </SettingsGroup>
    </div>
  )
}
