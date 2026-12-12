"use client"

import { X } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useRef, type ReactNode } from "react"
import { cx } from "@/lib/cx"
import { Button } from "../Button"
import { Heading } from "../Heading"
import styles from "./Modal.module.scss"

type ModalProps = {
  /** Stable id; the title gets `${id}-title` for aria-labelledby. */
  id: string
  open: boolean
  onClose: () => void
  title: ReactNode
  /** A line under the title saying what the dialog is about (linked with aria-describedby). */
  description?: ReactNode
  children: ReactNode
  footer?: ReactNode
  /** `any`: light dismiss + Esc (pickers). `closerequest`: Esc only. `none`: developer-controlled. */
  closedBy?: "any" | "closerequest" | "none"
  /** Called on Esc / request-close; return false to keep the dialog open (unsaved changes). */
  onCancel?: () => boolean
  variant?: "center" | "sheet" | "sheet-start"
  size?: "md" | "lg" | "xl"
}

// Native <dialog> opened with showModal() (modern-web-guidance `dialog`): the browser provides
// the modal semantics, focus handling, inert page, Esc and focus return. No role/aria-modal.
export function Modal({
  id,
  open,
  onClose,
  title,
  description,
  children,
  footer,
  closedBy = "any",
  onCancel,
  variant = "center",
  size = "md",
}: ModalProps) {
  const t = useTranslations("Common")
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    const handleClose = () => onClose()
    const handleCancel = (event: Event) => {
      if (onCancel && !onCancel()) event.preventDefault()
    }
    // Light-dismiss fallback where `closedby` is unsupported: a click on the backdrop targets the dialog itself.
    const handleClick = (event: MouseEvent) => {
      if (closedBy !== "any" || event.target !== dialog || "closedBy" in HTMLDialogElement.prototype) return
      dialog.close()
    }
    dialog.addEventListener("close", handleClose)
    dialog.addEventListener("cancel", handleCancel)
    dialog.addEventListener("click", handleClick)
    return () => {
      dialog.removeEventListener("close", handleClose)
      dialog.removeEventListener("cancel", handleCancel)
      dialog.removeEventListener("click", handleClick)
    }
  }, [onClose, onCancel, closedBy])

  return (
    <dialog
      ref={ref}
      id={id}
      aria-labelledby={`${id}-title`}
      aria-describedby={description ? `${id}-description` : undefined}
      className={cx(styles.modal, styles[`modal--${variant}`], styles[`modal--${size}`])}
      {...({ closedby: closedBy } as Record<string, string>)}
    >
      <div className={styles.modal__inner}>
        <header className={styles.modal__header}>
          <div className={styles.modal__heading}>
            <Heading as="h1" size="h3" id={`${id}-title`}>
              {title}
            </Heading>
            {description && (
              <p className={styles.modal__description} id={`${id}-description`}>
                {description}
              </p>
            )}
          </div>
          <Button icon={X} ariaLabel={t("close")} variant="ghost" size="sm" isRounded onClick={() => ref.current?.close()} />
        </header>
        <div className={styles.modal__body}>{children}</div>
        {footer && <footer className={styles.modal__footer}>{footer}</footer>}
      </div>
    </dialog>
  )
}
