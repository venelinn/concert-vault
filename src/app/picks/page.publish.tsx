import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"
import { PicksForm, type PickableConcert } from "@/components/PicksForm"
import { postersFor } from "@/lib/artwork/repo"
import { getDb } from "@/lib/db/connection"
import { publishedItems } from "@/lib/db/queries"
import { concertHref } from "@/lib/slug"
import styles from "../page.module.scss"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Picks")
  return { title: t("title") }
}

// My picks (spec 004), published copy only: the list itself lives in the friend's browser; this page
// ships what each concert looks like now (link, cover, quality) so picks render and send correctly.
export default async function PicksPage() {
  const db = getDb()
  const tQuality = await getTranslations("Quality")
  const items = publishedItems(db)
  const posters = postersFor(db, items.map((i) => i.id))
  const concerts: Record<string, PickableConcert> = {}
  for (const i of items) {
    concerts[i.id] = {
      href: concertHref({ id: i.id, artist: i.artist, title: i.title, venue: i.venue, date: i.date }),
      art: ((a) => (a ? { id: a.id, version: a.version } : null))(posters.get(i.id)),
      quality: i.quality?.resolution ? tQuality(`resolution.${i.quality.resolution}`) : null,
    }
  }
  return (
    <div className={styles.page}>
      <PicksForm concerts={concerts} />
    </div>
  )
}
