"use client"

import { Pencil, Shuffle, Trash2 } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useState, useTransition, type FormEvent } from "react"
import { deleteSongList } from "@/actions/collections"
import { editPlaylist, removePlaylist } from "@/actions/playlists"
import { PlaylistCover } from "@/components/PlaylistCover"
import { Button } from "@/components/ui/Button"
import { Input, Textarea } from "@/components/ui/Field"
import { Heading } from "@/components/ui/Heading"
import { Modal } from "@/components/ui/Modal"
import type { ArtworkView } from "@/lib/artwork/repo"
import styles from "./PlaylistHeader.module.scss"

type PlaylistHeaderProps = {
  id: string
  name: string
  description: string | null
  /** A collection (spec 012): no editing. */
  auto: boolean
  /** Concert pages for "Surprise me" (collections). */
  surprise?: string[]
  /** A song list (spec 012 phase 2): read-only, but the owner may delete it. */
  songList?: boolean
  meta: string
  covers: ArtworkView[]
  /** The first concert's wide picture, faded behind the header (as on the TV). */
  backdrop?: ArtworkView | null
}

// A playlist page's header (spec 011 US4): cover, name, description, count · length, and for the
// owner's own playlists Edit (name, description) and Delete; for a collection (spec 012), Surprise me.
export function PlaylistHeader({ id, name, description, auto, meta, covers, backdrop = null, surprise = [], songList = false }: PlaylistHeaderProps) {
  const t = useTranslations("Playlists")
  const tErr = useTranslations("Errors")
  const router = useRouter()
  const [dialog, setDialog] = useState<"edit" | "delete" | null>(null)
  const [draft, setDraft] = useState({ name, description: description ?? "" })
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const save = (e: FormEvent) => {
    e.preventDefault()
    startTransition(async () => {
      const result = await editPlaylist({ id, name: draft.name, description: draft.description })
      if (!result.ok) return setError(tErr(result.error, result.values))
      setDialog(null)
      router.refresh()
    })
  }
  const remove = () =>
    startTransition(async () => {
      await (songList ? deleteSongList({ id }) : removePlaylist({ id }))
      router.push("/playlists")
    })

  return (
    <header className={styles.header} data-backdrop={backdrop ? "" : undefined}>
      {backdrop && <img className={styles.header__backdrop} src={`/art/${backdrop.id}/lg?v=${backdrop.version}`} alt="" fetchPriority="high" decoding="async" />}
      <PlaylistCover covers={covers} size="hero" className={styles.header__cover} />
      <div className={styles.header__body}>
        <p className={styles.header__kind}>{t(songList ? "songListKind" : auto ? "collectionKind" : "kind")}</p>
        <Heading as="h1" size="h1">
          {name}
        </Heading>
        {description && <p className={styles.header__description}>{description}</p>}
        <p className={styles.header__meta}>{meta}</p>
        {songList && (
          <div className={styles.header__actions}>
            <Button icon={Trash2} label={t("delete")} variant="ghost" size="sm" onClick={() => setDialog("delete")} />
          </div>
        )}
        {auto && !songList && surprise.length > 0 && (
          <div className={styles.header__actions}>
            <Button icon={Shuffle} label={t("surprise")} variant="secondary" size="sm" onClick={() => router.push(surprise[Math.floor(Math.random() * surprise.length)])} />
          </div>
        )}
        {!auto && (
          <div className={styles.header__actions}>
            <Button icon={Pencil} label={t("edit")} variant="secondary" size="sm" onClick={() => setDialog("edit")} />
            <Button icon={Trash2} label={t("delete")} variant="ghost" size="sm" onClick={() => setDialog("delete")} />
          </div>
        )}
      </div>
      <Modal
        id="edit-playlist"
        open={dialog === "edit"}
        onClose={() => setDialog(null)}
        title={t("edit")}
        footer={<Button type="submit" form="edit-playlist-form" label={t("saveChanges")} variant="primary" loading={pending} disabled={!draft.name.trim()} />}
      >
        <form id="edit-playlist-form" className={styles.header__form} onSubmit={save}>
          <Input id="playlist-name" label={t("nameLabel")} value={draft.name} maxLength={80} onChange={(e) => setDraft({ ...draft, name: e.target.value })} error={error} full />
          <Textarea id="playlist-description" label={t("descriptionLabel")} value={draft.description} maxLength={500} rows={3} onChange={(e) => setDraft({ ...draft, description: e.target.value })} full />
        </form>
      </Modal>
      <Modal
        id="delete-playlist"
        open={dialog === "delete"}
        onClose={() => setDialog(null)}
        title={t("deleteTitle", { name })}
        description={t("deleteDescription")}
        footer={
          <>
            <Button label={t("cancel")} variant="ghost" onClick={() => setDialog(null)} />
            <Button label={t("delete")} variant="danger" loading={pending} onClick={remove} />
          </>
        }
      >
        {null}
      </Modal>
    </header>
  )
}
