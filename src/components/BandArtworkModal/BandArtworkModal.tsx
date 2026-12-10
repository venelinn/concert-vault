"use client"

import { Check, ImagePlus, Images, LoaderCircle, Trash2 } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useEffect, useId, useMemo, useState, useTransition, type DragEvent } from "react"
import { chooseBandArtwork, listBandArtwork, removeBandArtwork, uploadBandArtwork, type BandArtOption } from "@/actions/band-art"
import { Button, type ButtonVariant } from "@/components/ui/Button"
import { GradeBadge } from "@/components/ui/GradeBadge"
import { Modal } from "@/components/ui/Modal"
import { cx } from "@/lib/cx"
import { MAX_IMAGE_BYTES } from "@/lib/upload-limits"
import styles from "./BandArtworkModal.module.scss"

type Use = "photo" | "backdrop"
const USES: readonly Use[] = ["photo", "backdrop"]
type Outcome = { ok: boolean; error?: string; values?: Record<string, string | number> }

// "Band images" (dev only): pick the band card photo (catalog band card, Bands list, About) and the band
// page backdrop from the band's own images or its concerts' images, or add your own once for both.
type BandArtworkModalProps = {
  artistKey: string
  name: string
  /** The trigger's look: over the band hero by default. */
  triggerVariant?: ButtonVariant
}

export function BandArtworkModal({ artistKey, name, triggerVariant = "overlay" }: BandArtworkModalProps) {
  const t = useTranslations("BandArt")
  const tErr = useTranslations("Errors")
  const tGrade = useTranslations("Backdrops")
  const router = useRouter()
  const id = useId()
  const [open, setOpen] = useState(false)
  const [options, setOptions] = useState<{ photo: BandArtOption[]; backdrop: BandArtOption[] } | null>(null)
  const [message, setMessage] = useState<{ text: string; kind: "done" | "error" } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const [file, setFile] = useState<File | null>(null)
  const [uses, setUses] = useState<Use[]>(["photo", "backdrop"])
  const [dragging, setDragging] = useState(false)
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file])
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview])

  const load = async () => {
    const r = await listBandArtwork(artistKey)
    if (r.ok) setOptions({ photo: r.photo, backdrop: r.backdrop })
    else setMessage({ text: tErr(r.error, r.values), kind: "error" })
  }
  useEffect(() => {
    if (open) void listBandArtwork(artistKey).then((r) => r.ok && setOptions({ photo: r.photo, backdrop: r.backdrop }))
  }, [open, artistKey])

  const run = (key: string, fn: () => Promise<Outcome>, doneText: string) => {
    setBusy(key)
    setMessage(null)
    startTransition(async () => {
      const r = await fn()
      await load()
      setBusy(null)
      if (!r.ok) setMessage({ text: tErr(r.error ?? "saveFailed", r.values), kind: "error" })
      else {
        setMessage({ text: doneText, kind: "done" })
        router.refresh()
      }
    })
  }

  const pick = (next: File | undefined) => {
    if (!next) return
    if (next.size > MAX_IMAGE_BYTES || !next.type.startsWith("image/")) return setMessage({ text: tErr("invalidImage"), kind: "error" })
    setFile(next)
  }
  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    pick(e.dataTransfer.files[0])
  }
  const upload = () => {
    if (!file) return
    const fd = new FormData()
    fd.set("artistKey", artistKey)
    fd.set("file", file)
    for (const u of uses) fd.append("use", u)
    run(
      "upload",
      async () => {
        const r = await uploadBandArtwork(fd)
        if (r.ok) setFile(null)
        return r
      },
      t("added"),
    )
  }

  return (
    <>
      <Button icon={Images} label={t("open")} variant={triggerVariant} size="sm" isRounded onClick={() => setOpen(true)} />
      {open && (
        <Modal id={`band-art-${id}`} open={open} onClose={() => setOpen(false)} title={t("title", { name })} size="xl">
          <div className={styles.band}>
            <p className={cx(styles.band__message, message && styles[`band__message--${message.kind}`])} aria-live="polite">
              {message?.text}
            </p>

            <section className={styles.band__add} aria-labelledby={`${id}-add`}>
              <h3 id={`${id}-add`} className={styles.band__title}>
                {t("addTitle")}
              </h3>
              {!file ? (
                <label
                  className={styles.band__drop}
                  data-dragging={String(dragging)}
                  onDragOver={(e) => {
                    e.preventDefault()
                    setDragging(true)
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={onDrop}
                >
                  <input type="file" accept="image/*" className={styles.band__file} onChange={(e) => pick(e.target.files?.[0])} />
                  <ImagePlus className={styles["band__drop-icon"]} aria-hidden="true" />
                  <span>
                    <span className={styles["band__drop-title"]}>{t("dropTitle")}</span>
                    <span className={styles.band__hint}>{t("dropHint")}</span>
                  </span>
                </label>
              ) : (
                <div className={styles.band__chosen}>
                  <fieldset className={styles.band__uses}>
                    <legend className={styles.band__legend}>{t("useFor")}</legend>
                    {USES.map((use) => (
                      <label key={use} className={styles.band__use}>
                        {preview && <img src={preview} alt="" className={cx(styles.band__img, styles[`band__img--${use}`])} />}
                        <span className={styles["band__use-label"]}>
                          <input
                            type="checkbox"
                            className={styles.band__check}
                            checked={uses.includes(use)}
                            onChange={() => setUses((current) => USES.filter((u) => (u === use ? !current.includes(u) : current.includes(u))))}
                          />
                          {t(`use.${use}`)}
                        </span>
                      </label>
                    ))}
                  </fieldset>
                  <div className={styles.band__actions}>
                    <span className={styles.band__hint}>{file.name}</span>
                    <Button label={t("otherFile")} size="sm" variant="ghost" onClick={() => setFile(null)} disabled={pending} />
                    <Button icon={Check} label={busy === "upload" ? t("saving") : t("useImage")} variant="primary" loading={busy === "upload"} disabled={pending || uses.length === 0} onClick={upload} />
                  </div>
                </div>
              )}
            </section>

            <div className={styles.band__columns}>
              {USES.map((use) => {
                const list = options?.[use] ?? []
                const pinned = list.some((o) => o.chosen)
                return (
                  <section key={use} className={styles.band__section} aria-labelledby={`${id}-${use}`}>
                    <header className={styles.band__header}>
                      <div>
                        <h3 id={`${id}-${use}`} className={styles.band__title}>
                          {t(`use.${use}`)}
                        </h3>
                        <p className={styles.band__hint}>{t(`hint.${use}`)}</p>
                      </div>
                      {pinned && (
                        <Button label={t("auto")} size="sm" variant="ghost" disabled={pending} onClick={() => run("auto", () => chooseBandArtwork({ artistKey, use, artworkId: null }), t("autoDone"))} />
                      )}
                    </header>
                    {options === null ? (
                      <p className={styles.band__hint}>{t("loading")}</p>
                    ) : list.length === 0 ? (
                      <p className={styles.band__hint}>{t("none")}</p>
                    ) : (
                      <ul className={cx(styles.band__grid, styles[`band__grid--${use}`])}>
                        {list.map((o) => (
                          <li key={o.id} className={styles.band__item}>
                            <button
                              type="button"
                              className={styles.band__choice}
                              aria-pressed={o.inUse}
                              disabled={pending || o.inUse}
                              aria-label={t("useAs", { use: t(`use.${use}`).toLowerCase(), from: o.concertLabel ?? t("fromBand") })}
                              onClick={() => run(`choose:${o.id}`, () => chooseBandArtwork({ artistKey, use, artworkId: o.id }), t("nowInUse"))}
                            >
                              <img src={`/art/${o.id}/sm?v=${o.version}`} alt="" className={cx(styles.band__img, styles[`band__img--${use}`])} loading="lazy" />
                              <span className={styles.band__label}>{o.from === "band" ? t("fromBand") : o.concertLabel}</span>
                              {o.backdrop && (
                                <GradeBadge
                                  grade={o.backdrop.grade}
                                  text={tGrade("size", { width: o.backdrop.width, height: o.backdrop.height })}
                                  label={tGrade(`grade.${o.backdrop.grade}`)}
                                  className={styles.band__grade}
                                />
                              )}
                              {o.inUse && (
                                <span className={styles.band__badge}>
                                  <Check aria-hidden="true" />
                                  {t("inUse")}
                                </span>
                              )}
                              {busy === `choose:${o.id}` && (
                                <span className={styles.band__saving} role="status">
                                  <LoaderCircle className={styles["band__saving-icon"]} aria-hidden="true" />
                                  {t("saving")}
                                </span>
                              )}
                            </button>
                            {o.removable && (
                              <Button
                                icon={Trash2}
                                ariaLabel={t("remove")}
                                size="sm"
                                variant="overlay"
                                isRounded
                                className={styles.band__remove}
                                disabled={pending}
                                onClick={() => run(`remove:${o.id}`, () => removeBandArtwork({ artistKey, artworkId: o.id }), t("removed"))}
                              />
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                )
              })}
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}
