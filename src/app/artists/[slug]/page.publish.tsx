import { listBands } from "@/lib/db/bands"
import { getDb } from "@/lib/db/connection"

// Published copy: the same band page as locally, one static page per band.
export { default, generateMetadata } from "./page"

export const dynamicParams = false

export function generateStaticParams() {
  return listBands(getDb()).map((b) => ({ slug: b.slug }))
}
