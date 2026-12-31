import type { ReactNode } from "react"
import { useTranslations } from "next-intl"
import { Download } from "lucide-react"
import { Button } from "@/components/ui/Button"
import { Section } from "@/components/ui/Section"
import { formatClock, type ChapterFile, type Setlist as SetlistData, type SetlistEntry } from "@/lib/setlist"
import styles from "./Setlist.module.scss"

type SetlistProps = {
  setlist: SetlistData | null
  /** Something at the end of a song's row (Save to playlist, spec 011); nothing when it returns null. */
  action?: (entry: SetlistEntry) => ReactNode
  /** The chapters as files to download (published copy): one per video with song names. */
  downloads?: ChapterFile[]
}

// Concert setlist: chapter titles with start times, or one-file-per-song folders (FR-065).
export function Setlist({ setlist, action, downloads = [] }: SetlistProps) {
  const t = useTranslations("Setlist")
  if (!setlist) return null
  const count = setlist.parts.reduce((n, p) => n + p.entries.length, 0)
  return (
    <Section
      id="setlist"
      title={t("title")}
      // The chapters as files, on the heading's line (published copy).
      actions={
        downloads.length > 0
          ? downloads.map((d) => (
              <Button
                key={d.fileName}
                href={`data:text/plain;charset=utf-8,${encodeURIComponent(d.text)}`}
                download={d.fileName}
                icon={Download}
                size="sm"
                variant="outline"
                label={d.label ? t("downloadPart", { part: d.label }) : t("download")}
              />
            ))
          : undefined
      }
    >
      <p className={styles.setlist__meta}>
        {t("count", { count })} · {t(setlist.source === "chapters" ? "fromChapters" : "fromFiles")}
      </p>
      <div className={styles.setlist}>
        {setlist.parts.map((part, p) => (
          <div key={p} className={styles.setlist__part}>
            {part.label && <p className={styles.setlist__label}>{part.label}</p>}
            {/* Long lists split into two columns when there's room (mock: less scrolling). */}
            <ol className={styles.setlist__list} data-long={part.entries.length > 12 || undefined} data-actions={action ? true : undefined}>
              {part.entries.map((e, i) => (
                <li key={i} className={styles.setlist__item}>
                  <span className={styles.setlist__number} aria-hidden="true">
                    {i + 1}
                  </span>
                  <span className={styles.setlist__title}>{e.title}</span>
                  <span className={styles.setlist__time}>
                    {e.start !== null ? formatClock(e.start) : e.duration !== null ? formatClock(e.duration) : null}
                  </span>
                  {action && <span className={styles.setlist__action}>{action(e)}</span>}
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </Section>
  )
}
