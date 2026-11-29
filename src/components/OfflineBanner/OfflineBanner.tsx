import { HardDrive } from "lucide-react"
import { getTranslations } from "next-intl/server"
import styles from "./OfflineBanner.module.scss"

type OfflineBannerProps = { names: string[] }

// Lists offline sources; their concerts stay browsable (spec edge case "Source unreachable").
export async function OfflineBanner({ names }: OfflineBannerProps) {
  if (names.length === 0) return null
  const t = await getTranslations("OfflineBanner")
  return (
    <div className={styles.banner} role="status">
      <HardDrive className={styles.banner__icon} aria-hidden="true" />
      <p>{t("message", { count: names.length, names: names.join(", ") })}</p>
    </div>
  )
}
