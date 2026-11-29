import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"
import { Suspense } from "react"
import { PublishedCatalog } from "@/components/PublishedCatalog"
import type { PosterArtwork } from "@/components/ui/Poster"
import { artistArtFor, postersFor } from "@/lib/artwork/repo"
import { getDb } from "@/lib/db/connection"
import { catalogQuery, publishedItems } from "@/lib/db/queries"
import { DEFAULT_STATE } from "@/lib/search/url-state"
import styles from "../page.module.scss"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Catalog")
  return { title: t("title") }
}

// Published copy: every concert ships with the page; search, sort and filters run in the browser.
export default function PublishedCatalogPage() {
  const db = getDb()
  const items = publishedItems(db).map((i) => ({ ...i, sourceName: "", sourceId: "" }))
  const posters = Object.fromEntries(postersFor(db, items.map((i) => i.id)))
  const keys = [...new Set(items.map((i) => i.artistKey).filter((k): k is string => k !== null))]
  const bandPhotos: Record<string, PosterArtwork> = {}
  for (const [key, art] of artistArtFor(db, keys)) if (art.photo) bandPhotos[key] = art.photo
  const { genres } = catalogQuery(db, DEFAULT_STATE)
  return (
    <div className={styles.page}>
      <Suspense>
        <PublishedCatalog items={items} posters={posters} bandPhotos={bandPhotos} genres={genres} />
      </Suspense>
    </div>
  )
}
