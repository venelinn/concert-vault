"use client"

import { ChevronLeft, ChevronRight } from "lucide-react"
import { useTranslations } from "next-intl"
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import { Button } from "../Button"
import { Heading } from "../Heading"
import { cx } from "@/lib/cx"
import styles from "./Shelf.module.scss"

type ShelfProps = {
  id: string
  title: string
  seeAllHref?: string
  items: { key: string; node: ReactNode }[]
  /** Entrance on load: the title, then the items left to right, after `--shelf-intro-delay` (Home). */
  intro?: boolean
}

// Horizontal shelf (modern-web-guidance `carousel`): native scroll-snap track, finite prev/next
// buttons updated after scrolling settles, no custom arrow keys (native Tab/scroll preserved).
export function Shelf({ id, title, seeAllHref, items, intro }: ShelfProps) {
  const t = useTranslations("Shelf")
  const track = useRef<HTMLUListElement>(null)
  const prevBtn = useRef<HTMLDivElement>(null)
  const nextBtn = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ start: true, end: false })

  const update = useCallback(() => {
    const el = track.current
    if (!el) return
    const start = el.scrollLeft <= 4
    const end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4
    setEdges((prev) => {
      // Move focus to the opposite control when the focused one becomes disabled.
      if (start && !prev.start && prevBtn.current?.contains(document.activeElement)) nextBtn.current?.querySelector("button")?.focus()
      if (end && !prev.end && nextBtn.current?.contains(document.activeElement)) prevBtn.current?.querySelector("button")?.focus()
      return { start, end }
    })
  }, [])

  useEffect(() => {
    const el = track.current
    if (!el) return
    update()
    let timer: ReturnType<typeof setTimeout> | undefined
    const onScroll = () => {
      clearTimeout(timer)
      timer = setTimeout(update, 120)
    }
    const supportsScrollEnd = "onscrollend" in window
    el.addEventListener(supportsScrollEnd ? "scrollend" : "scroll", supportsScrollEnd ? update : onScroll, { passive: true })
    window.addEventListener("resize", update)
    return () => {
      el.removeEventListener(supportsScrollEnd ? "scrollend" : "scroll", supportsScrollEnd ? update : onScroll)
      window.removeEventListener("resize", update)
      clearTimeout(timer)
    }
  }, [update])

  const page = (direction: 1 | -1) => track.current?.scrollBy({ left: direction * track.current.clientWidth * 0.85, behavior: "smooth" })

  return (
    <section className={cx(styles.shelf, intro && styles["shelf--intro"])} aria-labelledby={`${id}-title`} aria-roledescription={t("roledescription")}>
      <div className={styles.shelf__header}>
        <Heading as="h2" size="h4" id={`${id}-title`}>
          {title}
        </Heading>
        {seeAllHref && <Button label={t("seeAll")} variant="ghost" size="sm" href={seeAllHref} />}
      </div>
      <div className={styles.shelf__viewport}>
        <div ref={prevBtn} className={styles.shelf__control} data-side="start">
          <Button icon={ChevronLeft} ariaLabel={t("previous")} variant="overlay" isRounded disabled={edges.start} onClick={() => page(-1)} />
        </div>
        <ul ref={track} className={styles.shelf__track}>
          {items.map((item, i) => (
            <li key={item.key} className={styles.shelf__item} role="group" aria-roledescription={t("slide")} aria-label={t("position", { n: i + 1, total: items.length })}>
              {item.node}
            </li>
          ))}
        </ul>
        <div ref={nextBtn} className={styles.shelf__control} data-side="end">
          <Button icon={ChevronRight} ariaLabel={t("next")} variant="overlay" isRounded disabled={edges.end} onClick={() => page(1)} />
        </div>
      </div>
    </section>
  )
}
