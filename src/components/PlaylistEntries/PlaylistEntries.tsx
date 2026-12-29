"use client"

import { ArrowDown, ArrowUp, GripVertical, ListMusic, RotateCcw, X } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useFormatter, useTranslations } from "next-intl"
import { useEffect, useLayoutEffect, useRef, useState, useTransition, type PointerEvent as ReactPointerEvent } from "react"
import { moveCollectionItem, resetCollectionOrder } from "@/actions/collections"
import { movePlaylistItem, removePlaylistItem } from "@/actions/playlists"
import { Button } from "@/components/ui/Button"
import { EmptyState } from "@/components/ui/EmptyState"
import { formatConcertDate } from "@/lib/format-date"
import type { PlaylistEntryView } from "@/lib/playlists/view"
import { formatClock } from "@/lib/setlist"
import { concertHref, stripArtistPrefix } from "@/lib/slug"
import { isVarious } from "@/lib/various"
import styles from "./PlaylistEntries.module.scss"

type PlaylistEntriesProps = {
  playlistId: string
  entries: PlaylistEntryView[]
  /** An own playlist (move and remove), a collection (move only, spec 012 FR-008), or read-only. */
  reorder: "playlist" | "collection" | null
  /** A collection in the owner's order: offers "Back to date order". */
  ordered?: boolean
}

type Drag = { from: number; pointerId: number; startY: number; startScroll: number; lastY: number; row: HTMLLIElement; frame: number }

/** Stable keys across moves (the same concert may be in a playlist twice). */
function keysOf(entries: PlaylistEntryView[]): string[] {
  const seen = new Map<string, number>()
  return entries.map((e) => {
    const base = `${e.item.concertId}-${e.item.songKey ?? ""}-${e.item.start ?? ""}`
    const n = (seen.get(base) ?? 0) + 1
    seen.set(base, n)
    return `${base}-${n}`
  })
}

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

// A playlist's entries in order (spec 011 US4, spec 012): a wide picture as on the TV, the song or concert,
// where it's from and its length. Rows move by dragging the handle or with Move up / Move down (the
// keyboard way); an own playlist's rows can also be removed. The new order is saved at once and reaches
// the TVs with the next NAS copy.
export function PlaylistEntries({ playlistId, entries, reorder, ordered = false }: PlaylistEntriesProps) {
  const t = useTranslations("Playlists")
  const tErr = useTranslations("Errors")
  const router = useRouter()
  const format = useFormatter()
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const [order, setOrder] = useState(entries)
  // Where the drop line sits (px from the list's top), while a dragged row would land somewhere new.
  const [markerY, setMarkerY] = useState<number | null>(null)
  const [dragging, setDragging] = useState<number | null>(null)
  const [announcement, setAnnouncement] = useState("")
  const listRef = useRef<HTMLOListElement>(null)
  const drag = useRef<Drag | null>(null)
  // Row positions before a move, for animating rows to their new places (FLIP).
  const before = useRef<Map<string, DOMRect> | null>(null)
  // After a keyboard move, focus stays on that row's button (the other one at the list's end).
  const refocus = useRef<{ key: string; dir: "up" | "down" } | null>(null)

  // The server's order wins once it arrives (after a save, or a change elsewhere).
  const [seen, setSeen] = useState(entries)
  if (entries !== seen) {
    setSeen(entries)
    setOrder(entries)
  }

  const keys = keysOf(order)

  useLayoutEffect(() => {
    const rects = before.current
    before.current = null
    const list = listRef.current
    const focus = refocus.current
    refocus.current = null
    if (focus && list) {
      const row = list.querySelector<HTMLLIElement>(`[data-key="${CSS.escape(focus.key)}"]`)
      const wanted = row?.querySelector<HTMLButtonElement>(`[data-move="${focus.dir}"]`)
      const target = wanted && !wanted.disabled ? wanted : row?.querySelector<HTMLButtonElement>(`[data-move="${focus.dir === "up" ? "down" : "up"}"]`)
      row?.scrollIntoView({ block: "nearest" })
      target?.focus({ preventScroll: true })
    }
    if (!rects || !list || reducedMotion()) return
    for (const row of list.querySelectorAll<HTMLLIElement>("[data-key]")) {
      const old = rects.get(row.dataset.key ?? "")
      if (!old) continue
      const now = row.getBoundingClientRect()
      const dy = old.top - now.top
      if (Math.abs(dy) > 0.5) row.animate([{ translate: `0 ${dy}px` }, { translate: "0 0" }], { duration: 220, easing: "cubic-bezier(0.2, 0, 0, 1)" })
    }
  }, [order])

  const canMove = reorder !== null
  const titleOf = (e: PlaylistEntryView) => {
    const show = stripArtistPrefix(e.concert.title, e.concert.artist) ?? e.concert.venue
    // "Various Artists" says little: a whole concert is named by its show alone.
    return e.songTitle ?? (isVarious(e.concert.artist) && show ? show : [e.concert.artist, show].filter(Boolean).join(" – "))
  }

  const save = (action: () => Promise<{ ok: boolean; error?: string }>) =>
    startTransition(async () => {
      const result = await action()
      setError(result.ok ? null : tErr(result.error ?? "saveFailed"))
      router.refresh()
    })

  const move = (from: number, to: number, dir?: "up" | "down") => {
    if (from === to || to < 0 || to >= order.length) return
    if (dir) refocus.current = { key: keys[from], dir }
    const list = listRef.current
    if (list) before.current = new Map([...list.querySelectorAll<HTMLLIElement>("[data-key]")].map((r) => [r.dataset.key ?? "", r.getBoundingClientRect()]))
    const next = [...order]
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved)
    setOrder(next)
    // Reset first, so the same words are announced again for a second move.
    setAnnouncement("")
    window.setTimeout(() => setAnnouncement(t("moved", { title: titleOf(moved), position: to + 1, count: next.length })), 100)
    save(() => (reorder === "collection" ? moveCollectionItem({ id: playlistId, from, to }) : movePlaylistItem({ id: playlistId, from, to })))
  }

  // ---- Pointer drag on the handle: the row follows the pointer, a line marks where it will land. ----

  /** Where the row would land: the slot before the first row whose middle is below the pointer. */
  const spotFor = (clientY: number): number => {
    const list = listRef.current
    if (!list) return 0
    const y = clientY - list.getBoundingClientRect().top
    const rows = [...list.querySelectorAll<HTMLLIElement>("[data-key]")]
    const i = rows.findIndex((r) => r.offsetTop + r.offsetHeight / 2 > y)
    return i === -1 ? rows.length : i
  }

  const follow = (d: Drag) => {
    d.row.style.setProperty("--_entries-drag-y", `${d.lastY - d.startY + (window.scrollY - d.startScroll)}px`)
    const spot = spotFor(d.lastY)
    // No marker where the row already is; otherwise in the gap above the row at the spot.
    const rows = listRef.current ? [...listRef.current.querySelectorAll<HTMLLIElement>("[data-key]")] : []
    const below = rows[spot]
    const above = rows[spot - 1]
    setMarkerY(spot === d.from || spot === d.from + 1 ? null : below ? below.offsetTop : above ? above.offsetTop + above.offsetHeight : 0)
  }

  // Near the top or bottom of the window, the page scrolls so far rows stay reachable.
  const scrollLoop = () => {
    const d = drag.current
    if (!d) return
    const zone = Math.min(d.row.offsetHeight, window.innerHeight / 3)
    const into = d.lastY < zone ? d.lastY - zone : d.lastY > window.innerHeight - zone ? d.lastY - (window.innerHeight - zone) : 0
    if (into !== 0) {
      window.scrollBy(0, Math.max(-24, Math.min(24, into / 3)))
      follow(d)
    }
    d.frame = requestAnimationFrame(scrollLoop)
  }

  const endDrag = (commit: boolean) => {
    const d = drag.current
    if (!d) return
    drag.current = null
    cancelAnimationFrame(d.frame)
    d.row.style.removeProperty("--_entries-drag-y")
    document.documentElement.removeAttribute("data-dragging")
    const spot = spotFor(d.lastY)
    setDragging(null)
    setMarkerY(null)
    const to = spot > d.from ? spot - 1 : spot
    if (commit && to !== d.from) move(d.from, to)
    else if (!commit) setAnnouncement(t("moveCancelled"))
  }

  const onPointerDown = (i: number) => (e: ReactPointerEvent<HTMLSpanElement>) => {
    if (e.button !== 0 || drag.current || pending) return
    const row = e.currentTarget.closest("li")
    if (!row) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { from: i, pointerId: e.pointerId, startY: e.clientY, startScroll: window.scrollY, lastY: e.clientY, row, frame: requestAnimationFrame(scrollLoop) }
    document.documentElement.setAttribute("data-dragging", "")
    setDragging(i)
  }
  const onPointerMove = (e: ReactPointerEvent<HTMLSpanElement>) => {
    const d = drag.current
    if (!d || e.pointerId !== d.pointerId) return
    d.lastY = e.clientY
    follow(d)
  }
  const onPointerUp = (e: ReactPointerEvent<HTMLSpanElement>) => {
    if (drag.current && e.pointerId === drag.current.pointerId) endDrag(e.type === "pointerup")
  }

  // Escape cancels a drag.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && drag.current) endDrag(false)
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  })

  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    if (markerY === null) list.style.removeProperty("--_entries-drop-y")
    else list.style.setProperty("--_entries-drop-y", `${markerY}px`)
  }, [markerY])

  if (order.length === 0) return <EmptyState icon={ListMusic} title={t("emptyTitle")} description={t("emptyDescription")} bordered />

  return (
    <>
      {error && (
        <p className={styles.entries__error} role="status">
          {error}
        </p>
      )}
      {reorder === "collection" && ordered && (
        <div className={styles.entries__toolbar}>
          <Button icon={RotateCcw} label={t("dateOrder")} variant="ghost" size="sm" disabled={pending} onClick={() => save(() => resetCollectionOrder({ id: playlistId }))} />
        </div>
      )}
      <p className={styles.entries__live} aria-live="polite">
        {announcement}
      </p>
      <ol ref={listRef} className={styles.entries} data-drop={markerY === null ? undefined : ""} data-movable={canMove || undefined}>
        {order.map((e, i) => {
          const show = stripArtistPrefix(e.concert.title, e.concert.artist) ?? e.concert.venue
          const from = [e.concert.artist, show, formatConcertDate(format, e.concert.date, "short")].filter(Boolean).join(" · ")
          const title = titleOf(e)
          const picture = e.backdrop ?? e.poster
          return (
            <li key={keys[i]} data-key={keys[i]} className={styles.entries__row} data-missing={e.missing || undefined} data-dragging={dragging === i || undefined}>
              {canMove && (
                <span
                  className={styles.entries__handle}
                  aria-hidden="true"
                  title={t("dragToMove", { title })}
                  onPointerDown={onPointerDown(i)}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerCancel={onPointerUp}
                  onLostPointerCapture={() => drag.current && endDrag(false)}
                >
                  <GripVertical />
                </span>
              )}
              <span className={styles.entries__number} aria-hidden="true">
                {i + 1}
              </span>
              {/* The picture opens it too; the title below is the one link keyboards and screen readers get. */}
              <Link href={concertHref(e.concert)} className={styles.entries__thumb} aria-hidden="true" tabIndex={-1} draggable={false} data-shape={e.backdrop ? "wide" : "poster"}>
                {picture && <img src={`/art/${picture.id}/sm?v=${picture.version}`} alt="" loading="lazy" decoding="async" draggable={false} />}
              </Link>
              <span className={styles.entries__text}>
                <Link href={concertHref(e.concert)} className={styles.entries__title} draggable={false}>
                  {title}
                </Link>
                <span className={styles.entries__from}>
                  {e.missing ? t("songMissing") : e.songTitle ? from : [t("wholeConcert"), formatConcertDate(format, e.concert.date, "short")].filter(Boolean).join(" · ")}
                </span>
              </span>
              <span className={styles.entries__length}>{e.seconds ? formatClock(e.seconds) : null}</span>
              {canMove && (
                <span className={styles.entries__actions}>
                  <Button icon={ArrowUp} ariaLabel={t("moveUp", { title })} variant="ghost" size="sm" isRounded data-move="up" disabled={i === 0} onClick={() => move(i, i - 1, "up")} />
                  <Button icon={ArrowDown} ariaLabel={t("moveDown", { title })} variant="ghost" size="sm" isRounded data-move="down" disabled={i === order.length - 1} onClick={() => move(i, i + 1, "down")} />
                  {reorder === "playlist" && <Button icon={X} ariaLabel={t("remove", { title })} variant="ghost" size="sm" isRounded disabled={pending} onClick={() => save(() => removePlaylistItem({ id: playlistId, item: e.item }))} />}
                </span>
              )}
            </li>
          )
        })}
      </ol>
    </>
  )
}
