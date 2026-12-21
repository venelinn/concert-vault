"use client"

import { Plus } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useState, useTransition, type FormEvent } from "react"
import { newPlaylist } from "@/actions/playlists"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Field"
import { Modal } from "@/components/ui/Modal"

// "New playlist" on the Playlists page: a name, then the new (empty) playlist opens.
export function NewPlaylistButton() {
  const t = useTranslations("Playlists")
  const tErr = useTranslations("Errors")
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const submit = (e: FormEvent) => {
    e.preventDefault()
    startTransition(async () => {
      const result = await newPlaylist({ name })
      if (!result.ok) return setError(tErr(result.error, result.values))
      setOpen(false)
      router.push(`/playlists/${result.id}`)
    })
  }

  return (
    <>
      <Button icon={Plus} label={t("new")} variant="secondary" onClick={() => setOpen(true)} />
      <Modal
        id="new-playlist"
        open={open}
        onClose={() => setOpen(false)}
        title={t("new")}
        footer={<Button type="submit" form="new-playlist-form" label={t("create")} variant="primary" loading={pending} disabled={!name.trim()} />}
      >
        <form id="new-playlist-form" onSubmit={submit}>
          <Input id="new-playlist-name" label={t("newLabel")} placeholder={t("newPlaceholder")} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} error={error} full autoFocus />
        </form>
      </Modal>
    </>
  )
}
