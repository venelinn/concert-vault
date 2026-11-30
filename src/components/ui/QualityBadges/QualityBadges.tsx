import { useTranslations } from "next-intl"
import { cx } from "@/lib/cx"
import { resolutionTone } from "@/lib/resolution-tone"
import type { Badge } from "@/lib/scan/quality"
import styles from "./QualityBadges.module.scss"

type QualityBadgesProps = { badges: Badge[]; size?: "sm" | "md"; className?: string }

// Netflix-style quality badges (FR-051): outlined, uppercase-ish tokens like "4K", "HDR", "Dolby Atmos".
export function QualityBadges({ badges, size = "md", className }: QualityBadgesProps) {
  const t = useTranslations("Quality")
  if (badges.length === 0) return null
  return (
    <ul className={cx(styles.badges, styles[`badges--${size}`], className)} aria-label={t("label")}>
      {badges.map((b) => (
        <li
          key={b.key}
          className={styles.badges__item}
          data-strong={String(b.key === "resolution" || b.key === "dolbyVision" || b.key === "atmos")}
          data-resolution={b.key === "resolution" ? resolutionTone(b.value) : undefined}
        >
          {b.key === "resolution" && t(`resolution.${b.value}`)}
          {b.key === "dolbyVision" && t("dolbyVision")}
          {b.key === "hdr" && b.value}
          {b.key === "atmos" && t("atmos")}
          {b.key === "dtsx" && t("dtsx")}
          {b.key === "channels" && b.value}
          {b.key === "lossless" &&
            (b.bitDepth && b.sampleRate
              ? t(b.hiRes ? "hiRes" : "losslessDetail", { bitDepth: b.bitDepth, sampleRate: Math.round(b.sampleRate / 100) / 10 })
              : t("lossless"))}
        </li>
      ))}
    </ul>
  )
}
