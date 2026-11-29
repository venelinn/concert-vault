import { Film, Music } from "lucide-react"
import { useFormatter, useTranslations } from "next-intl"
import { Section } from "@/components/ui/Section"
import type { MediaFileRow } from "@/lib/db/concerts"
import { classify } from "@/lib/scan/media-types"
import styles from "./ConcertFiles.module.scss"

type ConcertFilesProps = { files: MediaFileRow[] }

function clock(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = Math.floor(seconds % 60)
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`
}

function channels(n: number | null): string | null {
  if (!n) return null
  if (n >= 8) return "7.1"
  if (n >= 6) return "5.1"
  return n === 1 ? "Mono" : "Stereo"
}

// The concert's media files (FR-019) with full technical details (FR-052).
export function ConcertFiles({ files }: ConcertFilesProps) {
  const t = useTranslations("Concert")
  const tq = useTranslations("Quality")
  const format = useFormatter()
  const codec = (c: string | null) => (c ? (tq.has(`codecs.${c}`) ? tq(`codecs.${c}`) : c.toUpperCase()) : null)
  const technical = (f: MediaFileRow) => {
    const video = [
      codec(f.video_codec),
      f.width && f.height ? `${f.width}×${f.height}` : null,
      f.video_bit_depth && f.video_bit_depth > 8 ? `${f.video_bit_depth}-bit` : null,
      f.frame_rate ? `${format.number(f.frame_rate, { maximumFractionDigits: 3 })} fps` : null,
      f.hdr,
    ].filter(Boolean)
    const audio = [
      f.audio_profile ?? codec(f.audio_codec),
      channels(f.audio_channels),
      f.sample_rate ? `${format.number(f.sample_rate / 1000, { maximumFractionDigits: 1 })} kHz` : null,
      f.bit_depth ? `${f.bit_depth}-bit` : null,
      f.bitrate ? tq("bitrate", { mbps: format.number(f.bitrate / 1e6, { maximumFractionDigits: 1 }) }) : null,
    ].filter(Boolean)
    return [video.join(" · "), audio.join(" · ")].filter(Boolean).join("  —  ")
  }
  return (
    <Section id="files" title={t("files", { count: files.length })}>
      <ol className={styles.files}>
        {files.map((f) => {
          const Icon = classify(f.rel_path) === "video" ? Film : Music
          return (
            <li key={f.id} className={styles.files__row}>
              <Icon className={styles.files__icon} aria-hidden="true" />
              <span className={styles.files__main}>
                <span className={styles.files__name} title={f.rel_path}>
                  {f.rel_path.split("/").pop()}
                </span>
                {technical(f) && <span className={styles.files__tech}>{technical(f)}</span>}
              </span>
              <span className={styles.files__meta}>{f.format}</span>
              <span className={styles.files__meta}>{f.duration_seconds ? clock(f.duration_seconds) : "—"}</span>
              <span className={styles.files__meta}>
                {format.number(f.bytes / 1e6, { style: "unit", unit: "megabyte", maximumFractionDigits: 0 })}
              </span>
            </li>
          )
        })}
      </ol>
    </Section>
  )
}
