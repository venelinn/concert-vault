"use client"

import { useTranslations } from "next-intl"
import { useEffect, useRef, useState } from "react"
import { saveNotes } from "@/actions/concerts"
import { Textarea } from "@/components/ui/Field"
import { Section } from "@/components/ui/Section"
import styles from "./NotesEditor.module.scss"

type Status = "idle" | "saving" | "saved" | "error"

// Personal notes that save themselves (FR-020): 800 ms after typing stops, and on blur.
export function NotesEditor({ concertId, initial }: { concertId: string; initial: string }) {
  const t = useTranslations("Notes")
  const [value, setValue] = useState(initial)
  const [status, setStatus] = useState<Status>("idle")
  const saved = useRef(initial)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const save = async (text: string) => {
    if (text === saved.current) return
    setStatus("saving")
    const result = await saveNotes({ id: concertId, notes: text })
    if (result.ok) {
      saved.current = text
      setStatus("saved")
    } else setStatus("error")
  }

  useEffect(() => () => clearTimeout(timer.current), [])

  return (
    <Section
      id="notes"
      title={t("title")}
      // The save status sits beside the title (always mounted, so it's announced).
      actions={
        <p className={styles.notes__status} data-status={status} aria-live="polite">
          {status === "saving" && t("saving")}
          {status === "saved" && t("saved")}
          {status === "error" && t("error")}
        </p>
      }
    >
      <div className={styles.notes}>
        <Textarea
          id={`notes-${concertId}`}
          aria-label={t("label")}
          placeholder={t("placeholder")}
          value={value}
          maxLength={100_000}
          onChange={(e) => {
            const text = e.target.value
            setValue(text)
            setStatus("idle")
            clearTimeout(timer.current)
            timer.current = setTimeout(() => void save(text), 800)
          }}
          onBlur={() => {
            clearTimeout(timer.current)
            void save(value)
          }}
          full
        />
      </div>
    </Section>
  )
}
