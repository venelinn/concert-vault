"use client"

import { Trash2 } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useState, useTransition } from "react"
import { removeConcert } from "@/actions/concerts"
import { Button } from "@/components/ui/Button"
import { Modal } from "@/components/ui/Modal"

// Only for concerts missing from disk (FR-022): confirm, remove from the catalog, back to Concerts.
export function RemoveConcertButton({ concertId }: { concertId: string }) {
  const t = useTranslations("Corrections")
  const tCommon = useTranslations("Common")
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  return (
    <>
      <Button icon={Trash2} label={t("remove")} variant="danger" size="sm" onClick={() => setOpen(true)} />
      <Modal
        id={`remove-${concertId}`}
        open={open}
        onClose={() => setOpen(false)}
        closedBy="closerequest"
        title={t("removeTitle")}
        footer={
          <>
            <Button label={tCommon("cancel")} variant="ghost" onClick={() => setOpen(false)} autoFocus />
            <Button
              label={t("remove")}
              variant="danger"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  const result = await removeConcert({ id: concertId })
                  if (result.ok) router.replace("/catalog")
                })
              }
            />
          </>
        }
      >
        <p>{t("removeBody")}</p>
      </Modal>
    </>
  )
}
