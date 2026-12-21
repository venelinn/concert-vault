"use client"

import { Check, Globe, ImagePlus, Images, LoaderCircle, RefreshCw, Trash2 } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useEffect, useId, useMemo, useState, useTransition, type DragEvent } from "react"
import { chooseBandArtwork, listBandArtwork, onlineBandImages, pickOnlineBandImage, removeBandArtwork, uploadBandArtwork, type BandArtOption, type BandOnlineNote } from "@/actions/band-art"
import { chooseShowArtwork, listShowArtwork, onlineShowImages, pickOnlineShowImage, removeShowArtwork, uploadShowArtwork } from "@/actions/show-art"
import { onlineImageSizes } from "@/actions/fix"
import { Button, type ButtonVariant } from "@/components/ui/Button"
import { GradeBadge } from "@/components/ui/GradeBadge"
import { Modal } from "@/components/ui/Modal"
import { Skeleton } from "@/components/ui/Skeleton"
import { sizeGrade } from "@/lib/artwork/size-grade"
import { cx } from "@/lib/cx"
import type { OnlineImage } from "@/lib/online/providers"
import { MAX_IMAGE_BYTES } from "@/lib/upload-limits"
import styles from "./BandArtworkModal.module.scss"

type Use = "photo" | "backdrop"
const USES: readonly Use[] = ["photo", "backdrop"]
type Outcome = { ok: boolean; error?: string; values?: Record<string, string | number> }

// "Band images" (dev only): pick the band card photo (catalog band card, Bands list, About) and the band
// page backdrop from the band's own images or its concerts' images, or add your own once for both.
// With `showId`, the same for a TV show (spec 013 "Show images"): its cover and backdrop, from its
// episodes' images or its own, and TMDb instead of fanart.tv.
type BandArtworkModalProps = {
  name: string
  /** The trigger's look: over the band hero by default. */
  triggerVariant?: ButtonVariant
} & ({ artistKey: string; showId?: undefined } | { showId: string; artistKey?: undefined })

type Found = { photo: OnlineImage[]; backdrop: OnlineImage[]; notes: string[] }

/** The six things the modal does, for a band or for a show. */
function actionsFor(artistKey: string | undefined, showId: string | undefined) {
  if (showId)
    return {
      list: () => listShowArtwork(showId),
      choose: (use: Use, artworkId: string | null) => chooseShowArtwork({ showId, use, artworkId }),
      upload: (fd: FormData) => (fd.set("showId", showId), uploadShowArtwork(fd)),
      remove: (artworkId: string) => removeShowArtwork({ showId, artworkId }),
      online: () => onlineShowImages(showId),
      pickOnline: (use: Use, url: string) => pickOnlineShowImage({ showId, use, url }),
    }
  const key = artistKey ?? ""
  return {
    list: () => listBandArtwork(key),
    choose: (use: Use, artworkId: string | null) => chooseBandArtwork({ artistKey: key, use, artworkId }),
    upload: (fd: FormData) => (fd.set("artistKey", key), uploadBandArtwork(fd)),
    remove: (artworkId: string) => removeBandArtwork({ artistKey: key, artworkId }),
    online: () => onlineBandImages(key),
    pickOnline: (use: Use, url: string) => pickOnlineBandImage({ artistKey: key, use, url }),
  }
}

export function BandArtworkModal({ artistKey, showId, name, triggerVariant = "overlay" }: BandArtworkModalProps) {
  // The show's copy has the same keys as the band's.
  const t = useTranslations((showId ? "ShowArt" : "BandArt") as "BandArt")
  const api = useMemo(() => actionsFor(artistKey, showId), [artistKey, showId])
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
  const [online, setOnline] = useState(false)
  const [found, setFound] = useState<Found | null>(null)
  const [searching, setSearching] = useState(false)
  /** fanart.tv sends no sizes: they're read from the images while you look. */
  const [sizing, setSizing] = useState(false)
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file])
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview])

  const load = async () => {
    const r = await api.list()
    if (r.ok) setOptions({ photo: r.photo, backdrop: r.backdrop })
    else setMessage({ text: tErr(r.error, r.values), kind: "error" })
  }
  useEffect(() => {
    if (!open) return
    void api.list().then((r) => {
      if (!r.ok) return
      setOptions({ photo: r.photo, backdrop: r.backdrop })
      setOnline(r.online)
    })
  }, [open, api])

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
    fd.set("file", file)
    for (const u of uses) fd.append("use", u)
    run(
      "upload",
      async () => {
        const r = await api.upload(fd)
        if (r.ok) setFile(null)
        return r
      },
      t("added"),
    )
  }

  // fanart.tv is only asked when you press the button (it gets the band's MusicBrainz id, nothing else).
  const findOnline = async () => {
    setSearching(true)
    setMessage(null)
    const r = await api.online()
    setSearching(false)
    if (!r.ok) return setMessage({ text: tErr(r.error, r.values), kind: "error" })
    setFound(r)
    const unsized = [...r.photo, ...r.backdrop].filter((i) => !i.width || !i.height).map((i) => i.url)
    if (unsized.length === 0) return
    setSizing(true)
    const sized = await onlineImageSizes(unsized)
    setSizing(false)
    if (!sized.ok) return
    const fill = (list: OnlineImage[]) => list.map((i) => (sized.sizes[i.url] && !i.width ? { ...i, ...sized.sizes[i.url] } : i))
    setFound((current) => (current ? { ...current, photo: fill(current.photo), backdrop: fill(current.backdrop) } : current))
  }
  /** The fanart.tv image now in use for each place (stored images keep their source address). */
  const usedUrl = (use: Use) => options?.[use].find((o) => o.inUse)?.sourceUrl ?? null

  return (
    <>
      <Button icon={Images} label={t("open")} variant={triggerVariant} size="sm" isRounded onClick={() => setOpen(true)} />
      {open && (
        <Modal id={`${showId ? "show" : "band"}-art-${id}`} open={open} onClose={() => setOpen(false)} title={t("title", { name })} size="xl">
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

            <section className={styles.band__online} aria-labelledby={`${id}-online`}>
              <header className={styles.band__header}>
                <div>
                  <h3 id={`${id}-online`} className={styles.band__title}>
                    {t("onlineTitle")}
                  </h3>
                  <p className={styles.band__hint}>{t("onlineHint")}</p>
                </div>
                {online && (
                  <Button
                    icon={found ? RefreshCw : Globe}
                    label={searching ? t("searching") : found ? t("onlineRefresh") : t("onlineFind")}
                    size="sm"
                    variant="secondary"
                    loading={searching}
                    disabled={pending}
                    onClick={() => void findOnline()}
                  />
                )}
              </header>
              {!online && options !== null && <p className={styles.band__hint}>{t("onlineOff")}</p>}
              {searching && (
                <div role="status" className={styles.band__found}>
                  <p className={styles.band__hint}>{t("onlineSearching")}</p>
                  {USES.map((use) => (
                    <ul key={use} className={cx(styles.band__shelf, styles[`band__shelf--${use}`])} aria-hidden="true">
                      {Array.from({ length: use === "photo" ? 7 : 4 }, (_, i) => (
                        <li key={i}>
                          <Skeleton className={cx(styles.band__img, styles[`band__img--${use}`])} />
                        </li>
                      ))}
                    </ul>
                  ))}
                </div>
              )}
              {!searching && found && (
                <>
                  {found.notes.length > 0 && (
                    <ul className={styles.band__notes}>
                      {found.notes.map((n) => (
                        <li key={n}>{t(`onlineNote.${n as BandOnlineNote}`)}</li>
                      ))}
                    </ul>
                  )}
                  {found.notes.length === 0 && found.photo.length === 0 && found.backdrop.length === 0 && <p className={styles.band__hint}>{t("onlineNone")}</p>}
                  {USES.map((use) => {
                    const list = found[use]
                    if (list.length === 0) return null
                    return (
                      <div key={use} className={styles.band__found}>
                        <p className={styles["band__found-title"]}>{t("onlineFor", { use: t(`use.${use}`), count: list.length })}</p>
                        <ul className={cx(styles.band__shelf, styles[`band__shelf--${use}`])}>
                          {list.map((image) => {
                            const inUse = usedUrl(use) === image.url
                            const key = `online:${use}|${image.url}`
                            return (
                              <li key={image.url} className={styles.band__item}>
                                <button
                                  type="button"
                                  className={styles.band__choice}
                                  aria-pressed={inUse}
                                  disabled={pending || inUse}
                                  aria-label={t("useAs", { use: t(`use.${use}`).toLowerCase(), from: t("fromFanart") })}
                                  onClick={() => run(key, () => api.pickOnline(use, image.url), t("nowInUse"))}
                                >
                                  <img src={`/api/online/thumb?url=${encodeURIComponent(image.thumb)}`} alt="" className={cx(styles.band__img, styles[`band__img--${use}`])} loading="lazy" />
                                  {image.width && image.height ? (
                                    <GradeBadge
                                      grade={use === "backdrop" ? sizeGrade(image.width, image.height) : "good"}
                                      text={tGrade("size", { width: image.width, height: image.height })}
                                      label={use === "backdrop" ? tGrade(`grade.${sizeGrade(image.width, image.height)}`) : ""}
                                      plain={use !== "backdrop"}
                                      className={styles.band__grade}
                                    />
                                  ) : (
                                    sizing && <span className={styles.band__sizing} aria-hidden="true" />
                                  )}
                                  {inUse && (
                                    <span className={styles.band__badge}>
                                      <Check aria-hidden="true" />
                                      {t("inUse")}
                                    </span>
                                  )}
                                  {busy === key && (
                                    <span className={styles.band__saving} role="status">
                                      <LoaderCircle className={styles["band__saving-icon"]} aria-hidden="true" />
                                      {t("saving")}
                                    </span>
                                  )}
                                </button>
                              </li>
                            )
                          })}
                        </ul>
                      </div>
                    )
                  })}
                </>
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
                        <Button label={t("auto")} size="sm" variant="ghost" disabled={pending} onClick={() => run("auto", () => api.choose(use, null), t("autoDone"))} />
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
                              onClick={() => run(`choose:${o.id}`, () => api.choose(use, o.id), t("nowInUse"))}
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
                                onClick={() => run(`remove:${o.id}`, () => api.remove(o.id), t("removed"))}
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
