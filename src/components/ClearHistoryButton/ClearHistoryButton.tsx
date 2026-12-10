"use client"

import { Trash2 } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useState, useTransition } from "react"
import { clearWatchHistory } from "@/actions/history"
import { Button } from "@/components/ui/Button"
import { Modal } from "@/components/ui/Modal"

// Stats → Watching (spec 007 FR-007): confirm, then remove every recorded viewing.
export function ClearHistoryButton() {
  const t = useTranslations("Stats.watching")
  const tCommon = useTranslations("Common")
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  return (
    <>
      <Button icon={Trash2} label={t("clear")} variant="ghost" size="sm" onClick={() => setOpen(true)} />
      <Modal
        id="clear-watch-history"
        open={open}
        onClose={() => setOpen(false)}
        closedBy="closerequest"
        title={t("clearTitle")}
        footer={
          <>
            <Button label={tCommon("cancel")} variant="ghost" onClick={() => setOpen(false)} autoFocus />
            <Button
              label={t("clear")}
              variant="danger"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  const result = await clearWatchHistory()
                  if (result.ok) {
                    setOpen(false)
                    router.refresh()
                  }
                })
              }
            />
          </>
        }
      >
        <p>{t("clearBody")}</p>
      </Modal>
    </>
  )
}
