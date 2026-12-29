"use client"

import { Globe, ImagePlus, RotateCcw, Trash2, Users } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useEffect, useId, useRef, useState, useTransition, type DragEvent } from "react"
import { listMemberPhotos, removeMemberPhotoAction, resetMemberPhotoAction, updateMemberPhotos, uploadMemberPhoto, type MemberPhotoItem } from "@/actions/members"
import { Button, type ButtonVariant } from "@/components/ui/Button"
import { Modal } from "@/components/ui/Modal"
import { Skeleton } from "@/components/ui/Skeleton"
import { cx } from "@/lib/cx"
import { MAX_IMAGE_BYTES } from "@/lib/upload-limits"
import styles from "./MemberPhotosModal.module.scss"

type MemberPhotosModalProps = {
  artistKey: string
  name: string
  triggerVariant?: ButtonVariant
}

type Message = { text: string; kind: "done" | "error" }
type Outcome = { ok: boolean; error?: string; values?: Record<string, string | number> }

// "Member photos" (dev only, spec 017 M16): every member of the band with where the photo comes from.
// Update looks them all up online again; each member takes your own photo (button or drop) or loses theirs.
export function MemberPhotosModal({ artistKey, name, triggerVariant = "overlay" }: MemberPhotosModalProps) {
  const t = useTranslations("MemberPhotos")
  const tErr = useTranslations("Errors")
  const router = useRouter()
  const id = useId()
  const [open, setOpen] = useState(false)
  const [data, setData] = useState<{ members: MemberPhotoItem[]; online: boolean; identified: boolean } | null>(null)
  const [message, setMessage] = useState<Message | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [, startTransition] = useTransition()

  const load = async () => {
    const r = await listMemberPhotos(artistKey)
    if (r.ok) setData({ members: r.members, online: r.online, identified: r.identified })
    else setMessage({ text: tErr(r.error, r.values), kind: "error" })
  }
  useEffect(() => {
    if (!open) return
    void listMemberPhotos(artistKey).then((r) => r.ok && setData({ members: r.members, online: r.online, identified: r.identified }))
  }, [open, artistKey])

  const run = (key: string, fn: () => Promise<Outcome & { added?: number; withPhoto?: number; members?: number }>, done: (r: { added?: number; withPhoto?: number; members?: number }) => string) => {
    setBusy(key)
    setMessage(null)
    startTransition(async () => {
      const r = await fn()
      await load()
      setBusy(null)
      if (!r.ok) setMessage({ text: tErr(r.error ?? "saveFailed", r.values), kind: "error" })
      else {
        setMessage({ text: done(r), kind: "done" })
        router.refresh()
      }
    })
  }

  const update = () =>
    run("update", () => updateMemberPhotos(artistKey), (r) => t("updated", { added: r.added ?? 0, withPhoto: r.withPhoto ?? 0, members: r.members ?? 0 }))

  const upload = (member: MemberPhotoItem, file: File | undefined) => {
    if (!file) return
    if (file.size > MAX_IMAGE_BYTES || !file.type.startsWith("image/")) return setMessage({ text: tErr("invalidImage"), kind: "error" })
    const fd = new FormData()
    fd.set("memberId", member.id)
    fd.set("file", file)
    run(`upload-${member.id}`, () => uploadMemberPhoto(fd), () => t("added", { name: member.name }))
  }

  const current = data?.members.filter((m) => m.current) ?? []
  const former = data?.members.filter((m) => !m.current) ?? []
  const updateNote = !data ? null : !data.online ? t("onlineOff") : !data.identified ? t("notIdentified") : null

  return (
    <>
      <Button icon={Users} label={t("open")} variant={triggerVariant} size="sm" isRounded onClick={() => setOpen(true)} />
      {open && (
        <Modal id={`member-photos-${id}`} open={open} onClose={() => setOpen(false)} title={t("title", { name })} size="xl">
          <div className={styles.photos}>
            <section className={styles.photos__update} aria-labelledby={`${id}-update`}>
              <div className={styles["photos__update-text"]}>
                <h3 id={`${id}-update`} className={styles.photos__title}>
                  {t("updateTitle")}
                </h3>
                <p className={styles.photos__hint}>{updateNote ?? t("updateHint")}</p>
              </div>
              <Button
                icon={Globe}
                label={busy === "update" ? t("updating") : t("update")}
                variant="primary"
                size="sm"
                loading={busy === "update"}
                disabled={!data || !!updateNote || busy !== null}
                onClick={update}
              />
            </section>

            <p className={cx(styles.photos__message, message && styles[`photos__message--${message.kind}`])} aria-live="polite">
              {message?.text}
            </p>

            {!data ? (
              <ul className={styles.photos__grid} aria-busy="true" aria-label={t("loading")}>
                {Array.from({ length: 6 }, (_, i) => (
                  <li key={i} className={styles.photos__card}>
                    <Skeleton className={styles.photos__skeleton} />
                  </li>
                ))}
              </ul>
            ) : data.members.length === 0 ? (
              <p className={styles.photos__hint}>{t("none")}</p>
            ) : (
              <>
                <MemberGroup title={t("current")} members={current} busy={busy} onUpload={upload} onRun={run} />
                <MemberGroup title={t("former")} members={former} busy={busy} onUpload={upload} onRun={run} />
              </>
            )}
            <p className={styles.photos__hint}>{t("dropHint")}</p>
          </div>
        </Modal>
      )}
    </>
  )
}

type GroupProps = {
  title: string
  members: MemberPhotoItem[]
  busy: string | null
  onUpload: (member: MemberPhotoItem, file: File | undefined) => void
  onRun: (key: string, fn: () => Promise<Outcome>, done: () => string) => void
}

function MemberGroup({ title, members, busy, onUpload, onRun }: GroupProps) {
  const id = useId()
  if (members.length === 0) return null
  return (
    <section className={styles.photos__group} aria-labelledby={id}>
      <h3 id={id} className={styles.photos__title}>
        {title}
      </h3>
      <ul className={styles.photos__grid}>
        {members.map((m) => (
          <MemberCard key={m.id} member={m} busy={busy} onUpload={onUpload} onRun={onRun} />
        ))}
      </ul>
    </section>
  )
}

function MemberCard({ member: m, busy, onUpload, onRun }: Omit<GroupProps, "title" | "members"> & { member: MemberPhotoItem }) {
  const t = useTranslations("MemberPhotos")
  const input = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const working = busy === `upload-${m.id}` || busy === `remove-${m.id}` || busy === `reset-${m.id}`
  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    onUpload(m, e.dataTransfer.files[0])
  }
  // A known online photo not downloaded yet (throttled): "Not downloaded yet"; the next update tries it.
  const origin = !m.photo && (m.origin === "commons" || m.origin === "wikipedia") ? "pending" : (m.origin ?? "missing")

  return (
    <li
      className={styles.photos__card}
      data-dragging={String(dragging)}
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
    >
      <span className={cx(styles.photos__circle, styles[`photos__circle--tone-${m.tone}`])} aria-hidden="true">
        {m.photo ? (
          <>
            <img className={styles.photos__placeholder} src={m.photo.placeholder} alt="" />
            <img className={styles.photos__image} src={`/art/${m.photo.id}/sm?v=${m.photo.version}`} alt="" width={240} height={240} loading="lazy" decoding="async" />
          </>
        ) : (
          <span className={styles.photos__initials}>{m.initials}</span>
        )}
      </span>
      <span className={styles.photos__name}>{m.name}</span>
      {(m.roles.length > 0 || m.years) && <span className={styles.photos__meta}>{[m.roles.join(", "), m.years].filter(Boolean).join(" · ")}</span>}
      <span className={styles.photos__origin} data-origin={origin}>
        {t(`origin.${origin}`)}
      </span>
      <span className={styles.photos__actions}>
        <input
          ref={input}
          type="file"
          accept="image/*"
          className={styles.photos__file}
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            onUpload(m, e.target.files?.[0])
            e.target.value = ""
          }}
        />
        <Button
          icon={ImagePlus}
          ariaLabel={t("upload", { name: m.name })}
          variant="ghost"
          size="sm"
          isRounded
          loading={busy === `upload-${m.id}`}
          disabled={busy !== null && !working}
          onClick={() => input.current?.click()}
        />
        {m.photo && m.origin !== "manual" && (
          <Button
            icon={Trash2}
            ariaLabel={t("remove", { name: m.name })}
            variant="ghost"
            size="sm"
            isRounded
            loading={busy === `remove-${m.id}`}
            disabled={busy !== null && !working}
            onClick={() => onRun(`remove-${m.id}`, () => removeMemberPhotoAction(m.id), () => t("removed", { name: m.name }))}
          />
        )}
        {(m.origin === "manual" || m.origin === "removed") && (
          <Button
            icon={RotateCcw}
            ariaLabel={t("reset", { name: m.name })}
            variant="ghost"
            size="sm"
            isRounded
            loading={busy === `reset-${m.id}`}
            disabled={busy !== null && !working}
            onClick={() => onRun(`reset-${m.id}`, () => resetMemberPhotoAction(m.id), () => t("resetDone", { name: m.name }))}
          />
        )}
      </span>
    </li>
  )
}
