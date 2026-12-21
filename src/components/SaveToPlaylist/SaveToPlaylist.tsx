"use client"

import { ListPlus, Sparkles } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useId, useState, useTransition, type FormEvent } from "react"
import { saveSongList, songListIds } from "@/actions/collections"
import { newPlaylist, setInPlaylist } from "@/actions/playlists"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Field"
import { Modal } from "@/components/ui/Modal"
import { Tooltip } from "@/components/ui/Tooltip"
import { tidy } from "@/lib/collections/definitions"
import { guestsOf, songListId, songName, type SongListKind } from "@/lib/collections/song-lists"
import { itemKey, type PlaylistItemInput } from "@/lib/playlists/item-key"
import styles from "./SaveToPlaylist.module.scss"

export type PlaylistChoice = { id: string; name: string; keys: string[] }

type SaveToPlaylistProps = {
  item: PlaylistItemInput
  playlists: PlaylistChoice[]
  /** "full": round dark icon button (concert page, next to My list); "row": small, on a setlist row. */
  appearance?: "full" | "row"
  /** What is saved, for the button's name and the dialog ("Back in Black"); the concert when omitted. */
  songTitle?: string
}

// "Save to playlist" (spec 011 US1/US2), YouTube style: a dialog of playlists with ticks, and "New
// playlist". Each tick saves at once (optimistic; rolls back with a message if it fails).
export function SaveToPlaylist({ item, playlists, appearance = "full", songTitle }: SaveToPlaylistProps) {
  const t = useTranslations("Playlists")
  const tErr = useTranslations("Errors")
  const id = useId()
  const key = itemKey(item)
  const [open, setOpen] = useState(false)
  const [ticked, setTicked] = useState(() => new Set(playlists.filter((p) => p.keys.includes(key)).map((p) => p.id)))
  const [extra, setExtra] = useState<PlaylistChoice[]>([])
  const [name, setName] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  // Made here and not yet in the refreshed list from the server: shown first, once.
  const all = [...extra.filter((x) => !playlists.some((p) => p.id === x.id)), ...playlists]
  const label = songTitle ? t("saveSong", { title: songTitle }) : t("save")

  const toggle = (playlistId: string) => {
    const on = !ticked.has(playlistId)
    const flip = (value: boolean) =>
      setTicked((prev) => {
        const next = new Set(prev)
        if (value) next.add(playlistId)
        else next.delete(playlistId)
        return next
      })
    flip(on)
    setError(null)
    startTransition(async () => {
      const result = await setInPlaylist({ playlistId, item, on })
      if (!result.ok) {
        flip(!on)
        setError(tErr(result.error, result.values))
      }
    })
  }

  const create = (e: FormEvent) => {
    e.preventDefault()
    const clean = name.trim()
    if (!clean) return
    setError(null)
    startTransition(async () => {
      const result = await newPlaylist({ name: clean, item })
      if (!result.ok) return setError(tErr(result.error, result.values))
      setExtra((prev) => [{ id: result.id, name: clean, keys: [key] }, ...prev])
      setTicked((prev) => new Set(prev).add(result.id))
      setName("")
    })
  }

  const trigger =
    appearance === "row" ? (
      <Button icon={ListPlus} ariaLabel={label} variant="ghost" size="sm" isRounded className={styles.save__row} onClick={() => setOpen(true)} />
    ) : (
      <Tooltip label={t("save")}>
        <Button icon={ListPlus} ariaLabel={label} variant="dark" isRounded onClick={() => setOpen(true)} />
      </Tooltip>
    )

  return (
    <>
      {trigger}
      <Modal id={`save-${id}`} open={open} onClose={() => setOpen(false)} title={t("saveTitle")} description={songTitle} size="md">
        <div className={styles.save}>
          {all.length > 0 ? (
            <ul className={styles.save__list}>
              {all.map((p) => (
                <li key={p.id}>
                  <label className={styles.save__option}>
                    <input type="checkbox" checked={ticked.has(p.id)} onChange={() => toggle(p.id)} />
                    <span className={styles.save__name}>{p.name}</span>
                  </label>
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.save__empty}>{t("none")}</p>
          )}
          <form className={styles.save__new} onSubmit={create}>
            <Input id={`new-${id}`} label={t("newLabel")} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder={t("newPlaceholder")} full />
            <Button type="submit" label={t("create")} variant="primary" disabled={pending || !name.trim()} />
          </form>
          {open && songTitle && <SongListOffers title={songTitle} songKey={item.songKey ?? null} onError={setError} />}
          {error && (
            <p className={styles.save__error} role="status">
              {error}
            </p>
          )}
        </div>
      </Modal>
    </>
  )
}

type Offer = { kind: SongListKind; value: string; name: string; id: string }

/**
 * "Save as smart playlist" for a song (spec 012 phase 2): "Every <song>" and, for each guest credited in
 * its title, "Songs with <guest>". One press saves it; a saved one opens instead.
 */
function SongListOffers({ title, songKey, onError }: { title: string; songKey: string | null; onError: (message: string) => void }) {
  const t = useTranslations("Playlists")
  const tErr = useTranslations("Errors")
  const [saved, setSaved] = useState<Set<string> | null>(null)
  const [pending, startTransition] = useTransition()
  useEffect(() => {
    let live = true
    songListIds().then((ids) => live && setSaved(new Set(ids)))
    return () => {
      live = false
    }
  }, [])

  const offers: Offer[] = [
    ...(songKey ? [{ kind: "song" as const, value: songKey, name: t("songListEvery", { title: songName(title) }) }] : []),
    ...guestsOf(title).map((g) => ({ kind: "guest" as const, value: tidy(g), name: t("songListWith", { name: g }) })),
  ].map((o) => ({ ...o, id: songListId(o.kind, o.value) }))
  if (offers.length === 0 || saved === null) return null

  const save = (o: Offer) =>
    startTransition(async () => {
      const result = await saveSongList({ kind: o.kind, value: o.value, name: o.name })
      if (!result.ok) return onError(tErr(result.error, result.values))
      setSaved((prev) => new Set(prev).add(result.id))
    })

  return (
    <section className={styles.save__smart} aria-label={t("songListsLabel")}>
      <p className={styles["save__smart-title"]}>{t("songListsLabel")}</p>
      <ul className={styles["save__smart-list"]}>
        {offers.map((o) => (
          <li key={o.id}>
            {saved.has(o.id) ? (
              <Button icon={Sparkles} label={t("songListOpen", { name: o.name })} variant="ghost" size="sm" href={`/playlists/${o.id}`} />
            ) : (
              <Button icon={Sparkles} label={t("songListSave", { name: o.name })} variant="secondary" size="sm" disabled={pending} onClick={() => save(o)} />
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
