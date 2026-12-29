"use client"

import { Check, LoaderCircle, RotateCcw, X } from "lucide-react"
import { useRouter } from "next/navigation"
import { useFormatter, useTranslations } from "next-intl"
import { useState, useTransition, type ReactNode } from "react"
import { resetCorrections, saveCorrection, savePerformers, setConcertType, setMultiArtist } from "@/actions/concerts"
import { Button } from "@/components/ui/Button"
import { Combobox, type ComboOption } from "@/components/ui/Combobox"
import { Input, Select } from "@/components/ui/Field"
import { Modal } from "@/components/ui/Modal"
import { Section } from "@/components/ui/Section"
import { Switch } from "@/components/ui/Switch"
import { Tooltip } from "@/components/ui/Tooltip"
import type { ContentType, CorrectableField } from "@/lib/db/concerts"
import type { DetailOptions } from "@/lib/db/queries"
import { formatConcertDate } from "@/lib/format-date"
import { normalizeText } from "@/lib/search/normalize"
import { isVarious } from "@/lib/various"
import styles from "./CorrectionsPanel.module.scss"

export type FieldValues = { scanned: string | null; override: string | null }
type CorrectionsPanelProps = {
  concertId: string
  fields: Record<CorrectableField, FieldValues>
  options: DetailOptions
  performers: string[]
  /** A documentary / movie, a clip or a home video rather than a concert recording (null). */
  type: ContentType
}

const TYPES: { value: ContentType; label: "typeConcert" | "typeFilm" | "typeClip" | "typeHome" }[] = [
  { value: null, label: "typeConcert" },
  { value: "film", label: "typeFilm" },
  { value: "clip", label: "typeClip" },
  // Spec 018: kept out of Concerts; search and playlists still find it.
  { value: "home", label: "typeHome" },
]

type Status = "saving" | "saved" | null
/** Fields that can be saved empty on purpose (same as CLEARABLE_FIELDS on the server). */
const CLEARABLE: CorrectableField[] = ["venue", "city"]
const FIELDS: CorrectableField[] = ["artist", "date", "venue", "city"]

/** What the field shows: the correction, else what was read from the files ("" = cleared on purpose). */
const shown = ({ scanned, override }: FieldValues) => (override === "" ? "" : (override ?? scanned ?? ""))

// Details (FR-021): every field saves as you go (on Enter, a pick, or leaving it). Corrections win,
// survive syncs and can be reverted one by one or all at once.
export function CorrectionsPanel({ concertId, fields, options, performers, type }: CorrectionsPanelProps) {
  const t = useTranslations("Corrections")
  const tErr = useTranslations("Errors")
  const tCommon = useTranslations("Common")
  const router = useRouter()
  const [status, setStatus] = useState<Partial<Record<CorrectableField | "performers" | "event" | "type", Status>>>({})
  const [errors, setErrors] = useState<Partial<Record<CorrectableField, string>>>({})
  const [, startTransition] = useTransition()
  const [confirmReset, setConfirmReset] = useState(false)
  const anyOverride = FIELDS.some((f) => fields[f].override !== null)
  const event = isVarious(shown(fields.artist))

  // Re-render in place. The readable URL may now be out of date (it has the band and show in it), but
  // it still opens this concert; moving to the new URL would rebuild the whole page mid-edit.
  const settle = (key: keyof typeof status) => {
    setStatus((s) => ({ ...s, [key]: "saved" }))
    router.refresh()
  }

  const save = (field: CorrectableField, value: string | null, clear = false) => {
    setStatus((s) => ({ ...s, [field]: "saving" }))
    startTransition(async () => {
      const result = await saveCorrection({ id: concertId, field, value, clear })
      if (!result.ok) {
        setStatus((s) => ({ ...s, [field]: null }))
        setErrors((e) => ({ ...e, [field]: tErr(result.error, result.values) }))
        return
      }
      setErrors((e) => ({ ...e, [field]: undefined }))
      settle(field)
    })
  }

  /** Saves a text field when it changed: back to the files' value reverts, empty clears (venue/city). */
  const commit = (field: CorrectableField, raw: string) => {
    const value = raw.replace(/\s+/g, " ").trim()
    const { scanned, override } = fields[field]
    if (value === shown(fields[field])) return
    if (value === (scanned ?? "")) return save(field, null)
    if (!value) return CLEARABLE.includes(field) ? save(field, null, true) : override !== null ? save(field, null) : undefined
    save(field, value)
  }

  const toggleEvent = (on: boolean) => {
    setStatus((s) => ({ ...s, event: "saving" }))
    startTransition(async () => {
      const result = await setMultiArtist({ id: concertId, on })
      if (result.ok) settle("event")
      else setStatus((s) => ({ ...s, event: null }))
    })
  }

  const changeType = (next: ContentType) => {
    setStatus((s) => ({ ...s, type: "saving" }))
    startTransition(async () => {
      const result = await setConcertType({ id: concertId, type: next })
      if (result.ok) settle("type")
      else setStatus((s) => ({ ...s, type: null }))
    })
  }

  const storePerformers = (list: string[]) => {
    setStatus((s) => ({ ...s, performers: "saving" }))
    startTransition(async () => {
      const result = await savePerformers({ id: concertId, performers: list })
      if (result.ok) settle("performers")
      else setStatus((s) => ({ ...s, performers: null }))
    })
  }

  const bandOptions: ComboOption[] = options.bands.filter((b) => !isVarious(b.name)).map((b) => ({ value: b.name, meta: t("bandMeta", { count: b.count }) }))

  return (
    <Section
      id="details"
      title={t("title")}
      actions={
        anyOverride ? <Button icon={RotateCcw} label={t("resetAll")} size="sm" variant="ghost" onClick={() => setConfirmReset(true)} /> : undefined
      }
    >
      <p className={styles.details__lead}>{t("lead")}</p>
      <div className={styles.details}>
        <div className={styles.details__band}>
          <TextField
            id={`${concertId}-artist`}
            field="artist"
            values={fields.artist}
            options={bandOptions}
            placeholder={t("bandPlaceholder")}
            status={status.artist}
            error={errors.artist}
            disabled={event}
            onCommit={(v) => commit("artist", v)}
            onRevert={() => save("artist", null)}
          />
          <div className={styles.details__event}>
            <fieldset className={styles.details__type}>
              <legend className={styles.details__legend}>{t("type")}</legend>
              <div className={styles.details__segments}>
                {TYPES.map(({ value, label }) => (
                  <label key={label} className={styles.details__segment}>
                    <input
                      type="radio"
                      name={`${concertId}-type`}
                      className={styles["details__segment-input"]}
                      checked={type === value}
                      onChange={() => changeType(value)}
                    />
                    {t(label)}
                  </label>
                ))}
              </div>
              <SaveStatus status={status.type} />
            </fieldset>
            <Switch
              id={`${concertId}-event`}
              label={t("multiArtist")}
              description={t("multiArtistHint")}
              checked={event}
              onChange={(e) => toggleEvent(e.target.checked)}
            />
            <SaveStatus status={status.event} />
          </div>
        </div>
        {event && (
          <PerformersField
            id={`${concertId}-performers`}
            performers={performers}
            options={bandOptions}
            status={status.performers}
            onChange={storePerformers}
          />
        )}
        <DateField
          id={`${concertId}-date`}
          values={fields.date}
          status={status.date}
          error={errors.date}
          onSave={(v) => (v === (fields.date.scanned ?? "") ? save("date", null) : save("date", v))}
          onRevert={() => save("date", null)}
        />
        <TextField
          id={`${concertId}-venue`}
          field="venue"
          values={fields.venue}
          options={options.venues.map((v) => ({ value: v }))}
          placeholder={t("venuePlaceholder")}
          status={status.venue}
          error={errors.venue}
          onCommit={(v) => commit("venue", v)}
          onRevert={() => save("venue", null)}
        />
        <TextField
          id={`${concertId}-city`}
          field="city"
          values={fields.city}
          options={options.cities.map((v) => ({ value: v }))}
          placeholder={t("cityPlaceholder")}
          status={status.city}
          error={errors.city}
          onCommit={(v) => commit("city", v)}
          onRevert={() => save("city", null)}
        />
      </div>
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
              onClick={() =>
                startTransition(async () => {
                  await resetCorrections({ id: concertId })
                  setConfirmReset(false)
                  setStatus({})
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

/** "Saving…" / "Saved", announced politely. */
function SaveStatus({ status }: { status: Status | undefined }) {
  const t = useTranslations("Corrections")
  return (
    <span className={styles.details__status} role="status" data-status={status ?? "idle"}>
      {status === "saving" && <LoaderCircle className={styles["details__status-icon"]} aria-hidden="true" />}
      {status === "saved" && <Check className={styles["details__status-icon"]} aria-hidden="true" />}
      {status === "saving" ? t("saving") : status === "saved" ? t("saved") : null}
    </span>
  )
}

/** Under a field: what the files said and Revert (when corrected), and the save status. */
function FieldFoot({ values, display, status, onRevert }: { values: FieldValues; display?: (v: string) => string; status: Status | undefined; onRevert: () => void }) {
  const t = useTranslations("Corrections")
  // Always rendered, so the status region exists before it announces "Saving…".
  const corrected = values.override !== null
  const scanned = values.scanned ? (display ? display(values.scanned) : values.scanned) : null
  return (
    <div className={styles.details__foot}>
      {corrected && (
        <>
          <span className={styles.details__badge}>{t("corrected")}</span>
          <span className={styles.details__scanned}>{scanned ? t("fromFiles", { value: scanned }) : t("nothingFromFiles")}</span>
          <Tooltip label={t("revertShort")} align="end">
            <Button icon={RotateCcw} ariaLabel={t("revert", { value: scanned ?? "—" })} size="sm" variant="ghost" isRounded onClick={onRevert} />
          </Tooltip>
        </>
      )}
      <SaveStatus status={status} />
    </div>
  )
}

type TextFieldProps = {
  id: string
  field: CorrectableField
  values: FieldValues
  options: ComboOption[]
  placeholder: string
  status: Status | undefined
  error?: string
  disabled?: boolean
  onCommit: (value: string) => void
  onRevert: () => void
}

function TextField({ id, field, values, options, placeholder, status, error, disabled, onCommit, onRevert }: TextFieldProps) {
  const t = useTranslations("Corrections")
  const current = shown(values)
  const [draft, setDraft] = useState(current)
  const [seen, setSeen] = useState(current)
  // Saved (or changed elsewhere): show the stored value again.
  if (current !== seen) {
    setSeen(current)
    setDraft(current)
  }
  return (
    <div className={styles.details__field}>
      <Combobox
        id={id}
        label={t(`fields.${field}`)}
        listLabel={t("suggestions")}
        value={draft}
        options={options}
        placeholder={placeholder}
        error={error}
        disabled={disabled}
        onChange={setDraft}
        onCommit={onCommit}
        onEscape={() => setDraft(current)}
      />
      <FieldFoot values={values} status={status} onRevert={onRevert} />
    </div>
  )
}

const MIN_YEAR = 1950

type DateFieldProps = { id: string; values: FieldValues; status: Status | undefined; error?: string; onSave: (value: string) => void; onRevert: () => void }

/** Year, then optional month and day: concerts are often known only to the year or month. */
function DateField({ id, values, status, error, onSave, onRevert }: DateFieldProps) {
  const t = useTranslations("Corrections")
  const tFields = useTranslations("Corrections.fields")
  const format = useFormatter()
  const current = shown(values)
  const parts = (v: string) => {
    const m = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(v)
    return { year: m?.[1] ?? "", month: m?.[2] ?? "", day: m?.[3] ?? "" }
  }
  const [draft, setDraft] = useState(() => parts(current))
  const [seen, setSeen] = useState(current)
  const [yearError, setYearError] = useState<string | null>(null)
  if (current !== seen) {
    setSeen(current)
    setDraft(parts(current))
  }
  const maxYear = new Date().getUTCFullYear() + 1
  const daysIn = draft.year && draft.month ? new Date(Date.UTC(Number(draft.year), Number(draft.month), 0)).getUTCDate() : 31

  const commit = (next: { year: string; month: string; day: string }) => {
    setDraft(next)
    if (!next.year) return setYearError(null)
    const y = Number(next.year)
    if (!/^\d{4}$/.test(next.year) || y < MIN_YEAR || y > maxYear) return setYearError(t("yearInvalid", { max: maxYear }))
    setYearError(null)
    const month = next.month
    const lastDay = month ? new Date(Date.UTC(y, Number(month), 0)).getUTCDate() : 31
    const day = month && next.day && Number(next.day) <= lastDay ? next.day : ""
    const value = [next.year, month, day].filter(Boolean).join("-")
    if (value !== current) onSave(value)
  }

  const monthName = (m: number) => format.dateTime(new Date(Date.UTC(2000, m - 1, 1)), { month: "long", timeZone: "UTC" })
  const preview = formatConcertDate(format, current, "long")

  return (
    <fieldset className={styles.details__date}>
      <legend className={styles.details__legend}>{tFields("date")}</legend>
      <div className={styles["details__date-parts"]}>
        <Input
          id={`${id}-year`}
          label={t("year")}
          className={styles["details__date-year"]}
          inputMode="numeric"
          autoComplete="off"
          maxLength={4}
          placeholder="YYYY"
          value={draft.year}
          error={yearError ?? error}
          onChange={(e) => setDraft((d) => ({ ...d, year: e.target.value.replace(/\D/g, "").slice(0, 4) }))}
          onBlur={() => commit(draft)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault()
              commit(draft)
            }
          }}
        />
        <Select id={`${id}-month`} label={t("month")} value={draft.month} disabled={!draft.year} onChange={(e) => commit({ ...draft, month: e.target.value, day: e.target.value ? draft.day : "" })}>
          <option value="">{t("unknownMonth")}</option>
          {Array.from({ length: 12 }, (_, i) => (
            <option key={i} value={String(i + 1).padStart(2, "0")}>
              {monthName(i + 1)}
            </option>
          ))}
        </Select>
        <Select id={`${id}-day`} label={t("day")} value={draft.day} disabled={!draft.month} onChange={(e) => commit({ ...draft, day: e.target.value })}>
          <option value="">{t("unknownDay")}</option>
          {Array.from({ length: daysIn }, (_, i) => (
            <option key={i} value={String(i + 1).padStart(2, "0")}>
              {i + 1}
            </option>
          ))}
        </Select>
      </div>
      {/* The long form only adds something with a month ("Saturday, 25 April 2015"). */}
      {(!current || draft.month) && (
        <p id={`${id}-preview`} className={styles.details__preview}>
          {preview ?? t("dateEmpty")}
        </p>
      )}
      <FieldFoot values={values} display={(v) => formatConcertDate(format, v, "long") ?? v} status={status} onRevert={onRevert} />
    </fieldset>
  )
}

type PerformersFieldProps = { id: string; performers: string[]; options: ComboOption[]; status: Status | undefined; onChange: (list: string[]) => void }

/** Who played at a multi-artist event: names as chips, added with band suggestions. */
function PerformersField({ id, performers, options, status, onChange }: PerformersFieldProps) {
  const t = useTranslations("Corrections")
  const [draft, setDraft] = useState("")
  const taken = new Set(performers.map((p) => normalizeText(p)))
  const add = (raw: string) => {
    const name = raw.replace(/\s+/g, " ").trim()
    setDraft("")
    if (!name || taken.has(normalizeText(name))) return
    onChange([...performers, name])
  }
  return (
    <div className={styles.details__performers}>
      <PerformerChips performers={performers} onRemove={(name) => onChange(performers.filter((p) => p !== name))} />
      <Combobox
        id={id}
        label={t("performersAdd")}
        listLabel={t("suggestions")}
        value={draft}
        options={options.filter((o) => !taken.has(normalizeText(o.value)))}
        placeholder={t("bandPlaceholder")}
        onChange={setDraft}
        onCommit={add}
        onEscape={() => setDraft("")}
      />
      <div className={styles.details__foot}>
        <span className={styles.details__scanned}>{t("performersHint")}</span>
        <SaveStatus status={status} />
      </div>
    </div>
  )
}

function PerformerChips({ performers, onRemove }: { performers: string[]; onRemove: (name: string) => void }): ReactNode {
  const t = useTranslations("Corrections")
  return (
    <div className={styles.details__group}>
      <span className={styles.details__legend}>{t("performers")}</span>
      {performers.length === 0 ? (
        <p className={styles.details__scanned}>{t("noPerformers")}</p>
      ) : (
        <ul className={styles.details__chips}>
          {performers.map((name) => (
            <li key={name} className={styles.details__chip}>
              {name}
              <Button icon={X} ariaLabel={t("removePerformer", { name })} size="sm" variant="ghost" isRounded onClick={() => onRemove(name)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

