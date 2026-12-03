"use client"

import { CircleCheck, ListChecks, Send, X } from "lucide-react"
import { useTranslations } from "next-intl"
import { useId, useState, type FormEvent } from "react"
import { usePicks } from "@/components/PickButton"
import { Button } from "@/components/ui/Button"
import { EmptyState } from "@/components/ui/EmptyState"
import { Input, Textarea } from "@/components/ui/Field"
import type { PosterArtwork } from "@/components/ui/Poster"
import { FORM_PATH, formFields, validate } from "@/lib/picks/message"
import { formatSize, MAX_NAME, MAX_NOTE, totalBytes } from "@/lib/picks/picks"
import { clear, isPersistent, remove, rememberedName, rememberName } from "@/lib/picks/store"
import styles from "./PicksForm.module.scss"

export type PickableConcert = { href: string; art: Pick<PosterArtwork, "id" | "version"> | null; quality: string | null }

type PicksFormProps = {
  /** Every concert in this published copy, by id; picks not in it are "no longer available". */
  concerts: Record<string, PickableConcert>
}

type Phase = "idle" | "sending" | "sent" | "failed"

// My picks (spec 004 US1): the list, the totals, name + note, and Send to the site's own form.
export function PicksForm({ concerts }: PicksFormProps) {
  const t = useTranslations("Picks")
  const id = useId()
  const picks = usePicks()
  // The list is empty during prerender and hydration, so the form first renders in the browser.
  const [name, setName] = useState(rememberedName)
  const [note, setNote] = useState("")
  const [phase, setPhase] = useState<Phase>("idle")
  const [error, setError] = useState<"name" | "note" | null>(null)

  const available = picks.filter((p) => concerts[p.id])

  if (phase === "sent") {
    return <EmptyState icon={CircleCheck} title={t("sentTitle")} description={t("sentDescription")} action={{ label: t("browse"), href: "/catalog" }} bordered headingLevel="h1" />
  }
  if (picks.length === 0) {
    return <EmptyState icon={ListChecks} title={t("emptyTitle")} description={t("emptyDescription")} action={{ label: t("browse"), href: "/catalog" }} bordered headingLevel="h1" />
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const problem = validate(name, note, available.length)
    if (problem === "name" || problem === "note") {
      setError(problem)
      return
    }
    if (problem) return
    setError(null)
    setPhase("sending")
    const origin = window.location.origin
    const fields = formFields({ name, note, picks: available, hrefFor: (pickId) => (concerts[pickId] ? origin + concerts[pickId].href : null) })
    try {
      const res = await fetch(FORM_PATH, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(fields).toString() })
      if (!res.ok) throw new Error(String(res.status))
      rememberName(name.trim())
      clear()
      setNote("")
      setPhase("sent")
    } catch {
      setPhase("failed")
    }
  }

  return (
    <div className={styles.picks}>
      <header className={styles.picks__header}>
        <h1 className={styles.picks__title}>{t("title")}</h1>
        <p className={styles.picks__summary}>{t("summary", { count: available.length, total: formatSize(totalBytes(available)) })}</p>
        {!isPersistent() && <p className={styles.picks__notice}>{t("notSaved")}</p>}
      </header>

      <ul className={styles.picks__list}>
        {picks.map((p) => {
          const c = concerts[p.id]
          return (
            <li key={p.id} className={styles.picks__item} data-gone={c ? undefined : "true"}>
              {c?.art ? (
                <img className={styles.picks__cover} src={`/art/${c.art.id}/sm?v=${c.art.version}`} alt="" loading="lazy" decoding="async" />
              ) : (
                <span className={styles.picks__cover} aria-hidden="true" />
              )}
              <span className={styles.picks__text}>
                {c ? (
                  <a className={styles.picks__name} href={c.href}>
                    {p.title}
                  </a>
                ) : (
                  <span className={styles.picks__name}>{p.title}</span>
                )}
                <span className={styles.picks__meta}>{c ? [c.quality, formatSize(p.bytes)].filter(Boolean).join(" · ") : t("gone")}</span>
              </span>
              <Button icon={X} ariaLabel={t("remove", { title: p.title })} variant="ghost" size="sm" isRounded onClick={() => remove(p.id)} />
            </li>
          )
        })}
      </ul>

      <form className={styles.picks__form} onSubmit={submit} noValidate>
        <Input
          id={`${id}-name`}
          name="name"
          full
          label={t("nameLabel")}
          autoComplete="name"
          required
          maxLength={MAX_NAME}
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={error === "name" ? t("nameError") : undefined}
        />
        <Textarea
          id={`${id}-note`}
          name="note"
          full
          label={t("noteLabel")}
          hint={t("noteHint")}
          rows={3}
          maxLength={MAX_NOTE}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          error={error === "note" ? t("noteError") : undefined}
        />
        <p className={styles.picks__total} aria-live="polite">
          <span>{t("totalLabel")}</span>
          <strong>{t("total", { count: available.length, total: formatSize(totalBytes(available)) })}</strong>
        </p>
        {phase === "failed" && (
          <p className={styles.picks__failed} role="alert">
            {t("failed")}
          </p>
        )}
        <Button type="submit" icon={Send} label={t("send", { count: available.length })} variant="primary" loading={phase === "sending"} disabled={available.length === 0} />
      </form>
    </div>
  )
}
