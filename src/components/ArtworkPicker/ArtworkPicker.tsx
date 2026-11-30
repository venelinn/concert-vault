"use client"

import { Check, ImagePlus, Plus, Trash2 } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useId, useMemo, useState, type DragEvent } from "react"
import { artworkFromUrl, chooseArtwork, removeArtwork, reuseArtwork, uploadArtwork, type ArtworkOption } from "@/actions/fix"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Field"
import { cx } from "@/lib/cx"
import { MAX_IMAGE_BYTES } from "@/lib/upload-limits"
import styles from "./ArtworkPicker.module.scss"

type Role = "poster" | "backdrop"
type Outcome = { ok: boolean; error?: string; values?: Record<string, string | number> } | void

type ArtworkPickerProps = {
  concertId: string
  options: ArtworkOption[]
  onlineEnabled: boolean
  pending: boolean
  /** Runs an action, shows `done` (or the error) and reloads the options. */
  run: (fn: () => Promise<Outcome>, done?: string) => void
  onInvalid: (message: string) => void
}

const ROLES: readonly Role[] = ["poster", "backdrop"]

// "Fix details & artwork" → Artwork. Top: add your own image once (file or web address), previewed in
// both shapes, used wherever you tick. Below, side by side: Poster and Backdrop, where clicking an image
// puts it in use. Your images show in both columns; using one in the other column crops it to fit.
export function ArtworkPicker({ concertId, options, onlineEnabled, pending, run, onInvalid }: ArtworkPickerProps) {
  const t = useTranslations("Fix")
  const tErr = useTranslations("Errors")
  const id = useId()
  const [file, setFile] = useState<File | null>(null)
  const [roles, setRoles] = useState<Role[]>(["poster", "backdrop"])
  const [url, setUrl] = useState("")
  const [dragging, setDragging] = useState(false)

  // A local preview of the picked file (nothing is uploaded until "Add image").
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file])
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview])

  const pick = (next: File | undefined) => {
    if (!next) return
    if (next.size > MAX_IMAGE_BYTES || !next.type.startsWith("image/")) return onInvalid(tErr("invalidImage"))
    setFile(next)
  }
  const toggleRole = (role: Role) => setRoles((current) => ROLES.filter((r) => (r === role ? !current.includes(r) : current.includes(r))))
  const rolesLabel = roles.map((r) => t(`role.${r}`).toLowerCase()).join(` ${t("and")} `)

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    pick(e.dataTransfer.files[0])
  }

  const upload = () => {
    if (!file) return
    const fd = new FormData()
    fd.set("concertId", concertId)
    fd.set("file", file)
    for (const r of roles) fd.append("role", r)
    run(async () => {
      const r = await uploadArtwork(fd)
      if (r.ok) setFile(null)
      return r
    }, t("addedAs", { roles: rolesLabel }))
  }

  const use = (a: ArtworkOption, role: Role) =>
    a.reuseOf
      ? run(() => reuseArtwork({ concertId, artworkId: a.reuseOf!, role }), t("reused", { role: t(`role.${role}`).toLowerCase() }))
      : run(() => chooseArtwork({ concertId, role, artworkId: a.id }), t("nowInUse"))

  const roleChecks = (withPreview: boolean) =>
    ROLES.map((role) => (
      <label key={role} className={cx(withPreview ? styles.picker__use : styles.picker__chip, withPreview && styles[`picker__use--${role}`])}>
        {withPreview && preview && <img src={preview} alt="" className={cx(styles.picker__img, styles[`picker__img--${role}`])} />}
        <span className={styles["picker__use-label"]}>
          <input type="checkbox" className={styles.picker__check} checked={roles.includes(role)} onChange={() => toggleRole(role)} />
          {t(`role.${role}`)}
        </span>
      </label>
    ))

  return (
    <div className={styles.picker}>
      <section className={styles.picker__add} aria-labelledby={`${id}-add`}>
        <h3 id={`${id}-add`} className={styles.picker__title}>
          {t("addTitle")}
        </h3>

        {!file ? (
          <div className={styles.picker__sources}>
            <label
              className={styles.picker__drop}
              data-dragging={String(dragging)}
              onDragOver={(e) => {
                e.preventDefault()
                setDragging(true)
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
            >
              <input type="file" accept="image/*" className={styles.picker__file} onChange={(e) => pick(e.target.files?.[0])} />
              <span className={styles["picker__drop-icon"]} aria-hidden="true">
                <ImagePlus />
              </span>
              <span className={styles["picker__drop-text"]}>
                <span className={styles["picker__drop-title"]}>{t("dropTitle")}</span>
                <span className={styles.picker__hint}>{t("dropHint")}</span>
              </span>
            </label>

            {onlineEnabled && (
              <form
                className={styles.picker__url}
                onSubmit={(e) => {
                  e.preventDefault()
                  run(async () => {
                    const r = await artworkFromUrl({ concertId, roles, url })
                    if (r.ok) setUrl("")
                    return r
                  }, t("addedAs", { roles: rolesLabel }))
                }}
              >
                <Input id={`${id}-url`} type="url" label={t("urlLabel")} placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} full />
                <div className={styles["picker__url-row"]}>
                  <fieldset className={styles.picker__chips}>
                    <legend className={styles.picker__legend}>{t("useFor")}</legend>
                    {roleChecks(false)}
                  </fieldset>
                  <Button type="submit" icon={Check} label={t("fromUrl")} size="sm" variant="secondary" disabled={pending || !url || roles.length === 0} />
                </div>
              </form>
            )}
          </div>
        ) : (
          <div className={styles.picker__chosen}>
            <fieldset className={styles.picker__uses}>
              <legend className={styles.picker__legend}>{t("useFor")}</legend>
              {roleChecks(true)}
            </fieldset>
            <div className={styles.picker__actions}>
              <span className={styles.picker__hint}>{file.name}</span>
              <span className={styles.picker__hint}>{t("cropNote")}</span>
              {roles.length === 0 && <span className={styles.picker__warn}>{tErr("noArtworkRole")}</span>}
              <div className={styles.picker__buttons}>
                <Button label={t("otherFile")} size="sm" variant="ghost" onClick={() => setFile(null)} disabled={pending} />
                <Button icon={Check} label={t("addImage")} variant="primary" disabled={pending || roles.length === 0} onClick={upload} />
              </div>
            </div>
          </div>
        )}
      </section>

      <div className={styles.picker__columns}>
        {ROLES.map((role) => {
          const items = options.filter((o) => o.role === role)
          const pinned = items.some((o) => o.chosen)
          return (
            <section key={role} className={styles.picker__section} aria-labelledby={`${id}-${role}`}>
              <header className={styles.picker__header}>
                <div>
                  <h3 id={`${id}-${role}`} className={styles.picker__title}>
                    {t(`role.${role}`)}
                  </h3>
                  <p className={styles.picker__hint}>{t(`roleHint.${role}`)}</p>
                </div>
                {pinned && (
                  <Button
                    label={t("auto")}
                    size="sm"
                    variant="ghost"
                    disabled={pending}
                    onClick={() => run(() => chooseArtwork({ concertId, role, artworkId: null }), t("autoDone"))}
                  />
                )}
              </header>
              {items.length === 0 ? (
                <p className={styles.picker__hint}>{t("noneYet")}</p>
              ) : (
                <ul className={cx(styles.picker__grid, styles[`picker__grid--${role}`])}>
                  {items.map((a) => (
                    <li key={a.id} className={styles.picker__item}>
                      <button
                        type="button"
                        className={styles.picker__choice}
                        aria-pressed={a.inUse}
                        disabled={pending || a.inUse}
                        aria-label={a.reuseOf ? t("reuseAs", { role: t(`role.${role}`).toLowerCase() }) : t(role === "poster" ? "useAsPoster" : "useAsBackdrop")}
                        onClick={() => use(a, role)}
                      >
                        <img src={`/art/${a.reuseOf ?? a.id}/sm?v=${a.version}`} alt="" className={cx(styles.picker__img, styles[`picker__img--${role}`])} loading="lazy" />
                        <span className={styles.picker__origin}>{a.owner === "band" ? t("band") : t(`origin.${a.origin}`)}</span>
                        {a.inUse && (
                          <span className={styles.picker__badge}>
                            <Check aria-hidden="true" />
                            {t("inUse")}
                          </span>
                        )}
                        {a.reuseOf && (
                          <span className={styles.picker__reuse}>
                            <Plus aria-hidden="true" />
                            {t("useHere")}
                          </span>
                        )}
                      </button>
                      {a.removable && (
                        <Button
                          icon={Trash2}
                          ariaLabel={t("remove")}
                          size="sm"
                          variant="overlay"
                          isRounded
                          className={styles.picker__remove}
                          disabled={pending}
                          onClick={() => run(() => removeArtwork(a.id), t("removed"))}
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
  )
}
