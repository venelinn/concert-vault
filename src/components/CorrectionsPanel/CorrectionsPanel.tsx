"use client"

import { Eraser, Pencil, RotateCcw } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useState, useTransition } from "react"
import { resetCorrections, saveCorrection } from "@/actions/concerts"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Field"
import { Modal } from "@/components/ui/Modal"
import { Section } from "@/components/ui/Section"
import type { CorrectableField } from "@/lib/db/concerts"
import styles from "./CorrectionsPanel.module.scss"

export type FieldValues = { scanned: string | null; override: string | null }
type CorrectionsPanelProps = {
  concertId: string
  fields: Record<CorrectableField, FieldValues>
  /** Existing band names, suggested while typing an artist (picking one joins that band). */
  bandNames?: string[]
}

const FIELDS: CorrectableField[] = ["artist", "date", "venue", "city"]
/** Fields that can be saved empty on purpose (same as CLEARABLE_FIELDS on the server). */
const CLEARABLE: CorrectableField[] = ["venue", "city"]

// Correct artist / date / venue / city (FR-021); corrected values win, survive syncs, can be reverted.
export function CorrectionsPanel({ concertId, fields, bandNames = [] }: CorrectionsPanelProps) {
  const t = useTranslations("Corrections")
  const tErr = useTranslations("Errors")
  const tCommon = useTranslations("Common")
  const router = useRouter()
  const [editing, setEditing] = useState<CorrectableField | null>(null)
  const [draft, setDraft] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const [confirmReset, setConfirmReset] = useState(false)
  const anyOverride = FIELDS.some((f) => fields[f].override !== null)

  const apply = (field: CorrectableField, value: string | null, clear = false) =>
    startTransition(async () => {
      const result = await saveCorrection({ id: concertId, field, value, clear })
      if (!result.ok) return setError(tErr(result.error, result.values))
      setError(null)
      setEditing(null)
      // The readable URL may change when the artist/title changes.
      if (result.href) router.replace(result.href, { scroll: false })
      router.refresh()
    })

  return (
    <Section
      id="details"
      title={t("title")}
      actions={
        anyOverride ? (
          <Button
            icon={RotateCcw}
            label={t("resetAll")}
            size="sm"
            variant="ghost"
            disabled={pending}
            onClick={() => setConfirmReset(true)}
          />
        ) : undefined
      }
    >
      <dl className={styles.fields}>
        {FIELDS.map((field) => {
          const { scanned, override } = fields[field]
          // An empty correction: the owner cleared the field on purpose.
          const cleared = override === ""
          const current = cleared ? null : (override ?? scanned)
          return (
            <div key={field} className={styles.fields__row}>
              <dt className={styles.fields__label}>{t(`fields.${field}`)}</dt>
              <dd className={styles.fields__value}>
                {editing === field ? (
                  <form
                    className={styles.fields__form}
                    onSubmit={(e) => {
                      e.preventDefault()
                      apply(field, draft)
                    }}
                  >
                    <Input
                      id={`correct-${field}`}
                      aria-label={t(`fields.${field}`)}
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      placeholder={field === "date" ? "YYYY-MM-DD" : scanned ?? ""}
                      hint={field === "date" ? t("dateHint") : undefined}
                      error={error ?? undefined}
                      list={field === "artist" && bandNames.length ? `bands-${concertId}` : undefined}
                      autoComplete="off"
                      autoFocus
                      full
                    />
                    {field === "artist" && bandNames.length > 0 && (
                      <datalist id={`bands-${concertId}`}>
                        {bandNames.map((n) => (
                          <option key={n} value={n} />
                        ))}
                      </datalist>
                    )}
                    <div className={styles.fields__actions}>
                      <Button type="submit" label={tCommon("save")} variant="primary" size="sm" disabled={pending} />
                      {CLEARABLE.includes(field) && (
                        <Button icon={Eraser} label={t("clear")} variant="ghost" size="sm" disabled={pending} onClick={() => apply(field, null, true)} />
                      )}
                      <Button label={tCommon("cancel")} variant="ghost" size="sm" onClick={() => { setEditing(null); setError(null) }} />
                    </div>
                  </form>
                ) : (
                  <div className={styles.fields__display}>
                    <span className={styles.fields__text} data-empty={String(!current)}>
                      {current ?? (cleared ? t("cleared") : tCommon("unknown"))}
                    </span>
                    {override !== null && <span className={styles.fields__badge}>{t("corrected")}</span>}
                    <Button
                      icon={Pencil}
                      ariaLabel={t("edit", { field: t(`fields.${field}`) })}
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setDraft(current ?? "")
                        setError(null)
                        setEditing(field)
                      }}
                    />
                    {override !== null && (
                      <Button
                        icon={RotateCcw}
                        ariaLabel={t("revert", { value: scanned ?? tCommon("unknown") })}
                        size="sm"
                        variant="ghost"
                        disabled={pending}
                        onClick={() => apply(field, null)}
                      />
                    )}
                  </div>
                )}
              </dd>
            </div>
          )
        })}
      </dl>
      <Modal
        id={`reset-${concertId}`}
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        closedBy="closerequest"
        title={t("resetConfirm")}
        footer={
          <>
            <Button label={tCommon("cancel")} variant="ghost" onClick={() => setConfirmReset(false)} autoFocus />
            <Button
              label={t("resetAll")}
              variant="danger"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  const result = await resetCorrections({ id: concertId })
                  setConfirmReset(false)
                  if (result.ok && result.href) router.replace(result.href, { scroll: false })
                  router.refresh()
                })
              }
            />
          </>
        }
      >
        <p>{t("resetBody")}</p>
      </Modal>
    </Section>
  )
}
