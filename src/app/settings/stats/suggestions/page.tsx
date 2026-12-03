import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { getTranslations } from "next-intl/server"
import { SuggestionsForm } from "@/components/SuggestionsForm"
import { Breadcrumbs } from "@/components/ui/Breadcrumbs"
import { Heading } from "@/components/ui/Heading"
import { getDb } from "@/lib/db/connection"
import { EDITING_ENABLED } from "@/lib/edit-mode"
import { concertSuggestions } from "@/lib/fix/suggestions"
import { postersFor } from "@/lib/artwork/repo"
import { concertHref } from "@/lib/slug"
import page from "../../settings.module.scss"

export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Suggest")
  return { title: t("title") }
}

// Suggested bands, types, dates and venues (Stats → What needs work): worked out from file names, titles and stored
// descriptions, reviewed by the owner, saved as ordinary corrections. Editing builds only.
export default async function SuggestionsPage() {
  if (!EDITING_ENABLED) notFound()
  const t = await getTranslations("Suggest")
  const tStats = await getTranslations("Stats")
  const db = getDb()
  const found = concertSuggestions(db)
  const keys = new Map((db.prepare(`SELECT id, artist_key FROM concert WHERE id IN (${found.map(() => "?").join(",") || "NULL"})`).all(...found.map((c) => c.id)) as { id: string; artist_key: string | null }[]).map((r) => [r.id, r.artist_key]))
  const list = found.map((c) => ({
    ...c,
    artistKey: keys.get(c.id) ?? null,
    href: concertHref({ id: c.id, artist: c.artist, title: c.title, venue: c.venue, date: c.date }),
  }))
  // Plain objects: client components can't take Maps or SQLite rows.
  const posters = Object.fromEntries([...postersFor(db, list.map((c) => c.id))].map(([id, a]) => [id, { id: a.id, version: a.version, placeholder: a.placeholder }]))

  return (
    <div className={page.settings__page}>
      <header className={page.settings__header}>
        <Breadcrumbs label={t("breadcrumbs")} items={[{ label: tStats("title"), href: "/settings/stats" }, { label: t("title") }]} />
        <Heading as="h1" size="h1">
          {t("title")}
        </Heading>
        <p className={page.settings__lead}>{t("lead")}</p>
      </header>
      <SuggestionsForm concerts={list} posters={posters} />
    </div>
  )
}
