import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"
import { Copy } from "lucide-react"
import { DuplicateGroup } from "@/components/DuplicateGroup"
import { DuplicatesToolbar } from "@/components/DuplicatesToolbar"
import { EmptyState } from "@/components/ui/EmptyState"
import { Heading } from "@/components/ui/Heading"
import { postersFor } from "@/lib/artwork/repo"
import { getDb } from "@/lib/db/connection"
import { listSources } from "@/lib/db/sources"
import { duplicateGroups } from "@/lib/duplicates/queries"
import { EDITING_ENABLED } from "@/lib/edit-mode"
import styles from "../page.module.scss"

export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Duplicates")
  return { title: t("title") }
}

type DuplicatesPageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> }

// Duplicates (FR-024–FR-026): every group of copies of the same show, sorted by artist then date.
export default async function DuplicatesPage({ searchParams }: DuplicatesPageProps) {
  const params = await searchParams
  const dismissed = params.dismissed === "1"
  const db = getDb()
  const sources = listSources(db).map((s) => ({ id: s.id, name: s.name }))
  const sourceId = typeof params.source === "string" && sources.some((s) => s.id === params.source) ? params.source : null
  const groups = duplicateGroups(db, { dismissed, sourceId })
  const posters = Object.fromEntries(postersFor(db, groups.flatMap((g) => g.members.map((m) => m.id))))
  const t = await getTranslations("Duplicates")

  return (
    <div className={styles.page}>
      <Heading as="h1" size="h1">
        {t("title")}
      </Heading>
      <DuplicatesToolbar sources={sources} sourceId={sourceId} dismissed={dismissed} count={groups.length} />
      {groups.length === 0 ? (
        <EmptyState icon={Copy} title={dismissed ? t("noneDismissed") : t("none")} description={dismissed ? undefined : t("noneDescription")} bordered />
      ) : (
        groups.map((g) => <DuplicateGroup key={g.dupKey} group={g} posters={posters} editable={EDITING_ENABLED} />)
      )}
    </div>
  )
}
