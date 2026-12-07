import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"
import { Guide } from "@/components/Guide"
import styles from "../page.module.scss"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Guide")
  return { title: t("title") }
}

// Setup guide (published copy only): how a friend gets the catalog onto their Google TV.
export default function GuidePage() {
  return (
    <div className={styles.page}>
      <Guide />
    </div>
  )
}
