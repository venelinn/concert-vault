import { useTranslations } from "next-intl"
import { Section } from "@/components/ui/Section"
import styles from "./ConcertNotes.module.scss"

// Read-only notes for the published copy (FR-059); locally the NotesEditor is used instead.
export function ConcertNotes({ notes }: { notes: string }) {
  const t = useTranslations("Notes")
  const paragraphs = notes.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
  if (paragraphs.length === 0) return null
  return (
    <Section id="notes" title={t("title")}>
      <div className={styles.notes}>
        {paragraphs.map((p, i) => (
          <p key={i}>{p}</p>
        ))}
      </div>
    </Section>
  )
}
