import { useTranslations } from "next-intl"
import { Section } from "@/components/ui/Section"
import { formatClock, type Setlist as SetlistData } from "@/lib/setlist"
import styles from "./Setlist.module.scss"

// Concert setlist: chapter titles with start times, or one-file-per-song folders (FR-065).
export function Setlist({ setlist }: { setlist: SetlistData | null }) {
  const t = useTranslations("Setlist")
  if (!setlist) return null
  const count = setlist.parts.reduce((n, p) => n + p.entries.length, 0)
  return (
    <Section id="setlist" title={t("title")}>
      <p className={styles.setlist__meta}>
        {t("count", { count })} · {t(setlist.source === "chapters" ? "fromChapters" : "fromFiles")}
      </p>
      <div className={styles.setlist}>
        {setlist.parts.map((part, p) => (
          <div key={p} className={styles.setlist__part}>
            {part.label && <p className={styles.setlist__label}>{part.label}</p>}
            {/* Long lists split into two columns when there's room (mock: less scrolling). */}
            <ol className={styles.setlist__list} data-long={part.entries.length > 12 || undefined}>
              {part.entries.map((e, i) => (
                <li key={i} className={styles.setlist__item}>
                  <span className={styles.setlist__number} aria-hidden="true">
                    {i + 1}
                  </span>
                  <span className={styles.setlist__title}>{e.title}</span>
                  <span className={styles.setlist__time}>
                    {e.start !== null ? formatClock(e.start) : e.duration !== null ? formatClock(e.duration) : null}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </Section>
  )
}
