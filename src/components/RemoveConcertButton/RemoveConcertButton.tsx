"use client"

import { Trash2 } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useState, useTransition } from "react"
import { removeConcert } from "@/actions/concerts"
import { Button } from "@/components/ui/Button"
import { Modal } from "@/components/ui/Modal"

type RemoveConcertButtonProps = {
  concertId: string
  /** In a list of missing concerts: an icon button named after the concert, and the list stays. */
  inList?: { name: string }
}

// Only for concerts missing from disk (FR-022): confirm, remove from the catalog, back to Concerts (or,
// in the list of missing concerts, stay on it).
export function RemoveConcertButton({ concertId, inList }: RemoveConcertButtonProps) {
  const t = useTranslations("Corrections")
  const tCommon = useTranslations("Common")
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  return (
    <>
      {inList ? (
        <Button icon={Trash2} ariaLabel={t("removeNamed", { name: inList.name })} variant="danger" size="sm" isRounded onClick={() => setOpen(true)} />
      ) : (
        <Button icon={Trash2} label={t("remove")} variant="danger" size="sm" onClick={() => setOpen(true)} />
      )}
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
                  if (!result.ok) return
                  setOpen(false)
                  if (inList) router.refresh()
                  else router.replace("/catalog")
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
