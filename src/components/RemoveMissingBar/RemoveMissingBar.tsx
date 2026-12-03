"use client"

import { CircleAlert, Trash2 } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useState, useTransition } from "react"
import { removeMissingConcerts } from "@/actions/concerts"
import { Button } from "@/components/ui/Button"
import { Modal } from "@/components/ui/Modal"
import styles from "./RemoveMissingBar.module.scss"

// Catalog → "files missing" (linked from a sync's "N missing"): what's gone, and one button to remove
// them all from the catalog after you moved them on purpose. Each concert page also has its own Remove.
export function RemoveMissingBar({ count }: { count: number }) {
  const t = useTranslations("Catalog.missingFiles")
  const tCommon = useTranslations("Common")
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [done, setDone] = useState<number | null>(null)
  const [pending, startTransition] = useTransition()

  if (count === 0 && done === null) return null

  return (
    <section className={styles.missing} aria-labelledby="missing-files-title">
      <CircleAlert className={styles.missing__icon} aria-hidden="true" />
      <div className={styles.missing__text}>
        <p id="missing-files-title" className={styles.missing__title}>
          {done !== null ? t("removed", { count: done }) : t("title", { count })}
        </p>
        {done === null && <p className={styles.missing__body}>{t("body")}</p>}
      </div>
      {done === null && <Button icon={Trash2} label={t("remove", { count })} variant="danger" size="sm" isRounded onClick={() => setOpen(true)} />}
      <Modal
        id="remove-missing"
        open={open}
        onClose={() => setOpen(false)}
        closedBy="closerequest"
        title={t("confirmTitle", { count })}
        footer={
          <>
            <Button label={tCommon("cancel")} variant="ghost" onClick={() => setOpen(false)} autoFocus />
            <Button
              label={t("remove", { count })}
              variant="danger"
              loading={pending}
              onClick={() =>
                startTransition(async () => {
                  const result = await removeMissingConcerts()
                  setOpen(false)
                  if (result.ok) {
                    setDone(result.removed)
                    router.refresh()
                  }
                })
              }
            />
          </>
        }
      >
        <p>{t("confirmBody")}</p>
      </Modal>
    </section>
  )
}
