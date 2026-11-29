"use client"

import { ArrowUp, Folder, HardDrive, House } from "lucide-react"
import { useTranslations } from "next-intl"
import { useCallback, useEffect, useState, useTransition, type FormEvent } from "react"
import { listFolders, type FolderListing } from "@/actions/sources"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Field"
import { Modal } from "@/components/ui/Modal"
import type { Err } from "@/lib/result"
import styles from "./FolderPicker.module.scss"

type FolderPickerProps = {
  id: string
  open: boolean
  title: string
  confirmLabel: string
  initialPath?: string
  /** Show the optional source-name field (adding a source). */
  withName?: boolean
  onClose: () => void
  /** Returns an error to show, or nothing on success (the caller closes the picker). */
  onConfirm: (path: string, name?: string) => Promise<Err | void>
}

// Server-backed folder browser (research R2): a browser can't reveal real paths, the local server can.
export function FolderPicker({ id, open, title, confirmLabel, initialPath, withName, onClose, onConfirm }: FolderPickerProps) {
  const t = useTranslations("FolderPicker")
  const tErr = useTranslations("Errors")
  const [listing, setListing] = useState<FolderListing | null>(null)
  const [pathInput, setPathInput] = useState("")
  const [name, setName] = useState("")
  const [error, setError] = useState<Err | null>(null)
  const [pending, startTransition] = useTransition()

  const browse = useCallback((target?: string) => {
    startTransition(async () => {
      const result = await listFolders(target)
      if (result.ok) {
        setListing(result.listing)
        setPathInput(result.listing.path)
        setError(null)
      } else {
        setError(result)
      }
    })
  }, [])

  useEffect(() => {
    if (open) browse(initialPath)
  }, [open, initialPath, browse])

  const submit = (event?: FormEvent) => {
    event?.preventDefault()
    startTransition(async () => {
      const failure = await onConfirm(pathInput, withName ? name : undefined)
      if (failure) setError(failure)
    })
  }

  return (
    <Modal
      id={id}
      open={open}
      onClose={onClose}
      title={title}
      size="lg"
      footer={
        <>
          <Button label={t("cancel")} variant="ghost" onClick={onClose} />
          <Button label={confirmLabel} variant="primary" onClick={() => submit()} disabled={pending || !pathInput} />
        </>
      }
    >
      <form className={styles.picker} onSubmit={submit}>
        <div className={styles.picker__shortcuts} role="group" aria-label={t("shortcuts")}>
          {listing?.shortcuts.map((s) => (
            <Button
              key={s.path}
              size="sm"
              variant="ghost"
              isRounded
              icon={s.label === "home" ? House : HardDrive}
              label={s.label === "home" ? t("home") : s.label}
              onClick={() => browse(s.path)}
            />
          ))}
        </div>

        <Input
          id={`${id}-path`}
          label={t("path")}
          value={pathInput}
          onChange={(e) => setPathInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault()
              browse(pathInput)
            }
          }}
          hint={t("pathHint")}
          spellCheck={false}
          autoComplete="off"
          full
        />

        <div className={styles.picker__browser} aria-busy={pending}>
          {listing?.parent && (
            <Button icon={ArrowUp} label={t("up")} variant="ghost" size="sm" onClick={() => browse(listing.parent ?? undefined)} />
          )}
          <ul className={styles.picker__list} aria-label={t("folders")}>
            {listing?.folders.map((folder) => (
              <li key={folder}>
                <Button
                  icon={Folder}
                  label={folder}
                  variant="ghost"
                  full
                  className={styles.picker__folder}
                  onClick={() => browse(`${listing.path}/${folder}`)}
                />
              </li>
            ))}
            {listing && listing.folders.length === 0 && <li className={styles.picker__empty}>{t("noSubfolders")}</li>}
          </ul>
        </div>

        {withName && (
          <Input
            id={`${id}-name`}
            label={t("name")}
            hint={t("nameHint")}
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
            full
          />
        )}

        {error && (
          <p className={styles.picker__error} role="alert">
            {tErr(error.error, error.values)}
          </p>
        )}
      </form>
    </Modal>
  )
}
