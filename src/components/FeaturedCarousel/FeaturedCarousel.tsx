"use client"

import { Pause, Play } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react"
import styles from "./FeaturedCarousel.module.scss"

type FeaturedCarouselProps = {
  /** One HomeHero per featured concert. */
  slides: { key: string; name: string; node: ReactNode }[]
}

/** A horizontal swipe longer than this (px) moves to the next or previous concert. */
const SWIPE = 48

// "Featured tonight" on Home, like the Google TV hero: the concerts lie on top of each other and the
// shown one fades in while its backdrop slowly zooms in. Pills bottom left choose one; the shown pill is
// wider and fills up over 9 s (in the SCSS), and when it's full the next concert fades in. The fill
// animation is the timer, so hovering, focusing inside, the pause button and reduced motion simply
// pause it. Arrow keys and a swipe move to the next or previous concert. Hidden slides are inert.
export function FeaturedCarousel({ slides }: FeaturedCarouselProps) {
  const t = useTranslations("Home")
  const [current, setCurrent] = useState(0)
  const [paused, setPaused] = useState(false)
  const [status, setStatus] = useState("")
  const swipeFrom = useRef<number | null>(null)
  const count = slides.length

  // Reduced motion: nothing moves by itself.
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)")
    const sync = () => media.matches && setPaused(true)
    sync()
    media.addEventListener("change", sync)
    return () => media.removeEventListener("change", sync)
  }, [])

  const go = (index: number, byPerson: boolean) => {
    const next = (index + count) % count
    setCurrent(next)
    // Announced only when the person moved it, so the timer doesn't keep talking.
    if (byPerson) setStatus(t("featuredStatus", { index: next + 1, count, name: slides[next].name }))
  }

  if (count === 0) return null
  if (count === 1) return <section aria-label={t("featured")}>{slides[0].node}</section>

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return
    if ((e.target as HTMLElement).closest("input, textarea, select")) return
    e.preventDefault()
    go(current + (e.key === "ArrowRight" ? 1 : -1), true)
  }
  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") swipeFrom.current = e.clientX
  }
  const onPointerUp = (e: PointerEvent) => {
    if (swipeFrom.current === null) return
    const dx = e.clientX - swipeFrom.current
    swipeFrom.current = null
    if (Math.abs(dx) > SWIPE) go(current + (dx < 0 ? 1 : -1), true)
  }

  return (
    <section className={styles.featured} aria-roledescription={t("carousel")} aria-label={t("featured")} data-paused={paused} onKeyDown={onKeyDown}>
      <div className={styles.featured__stage} onPointerDown={onPointerDown} onPointerUp={onPointerUp} onPointerCancel={() => (swipeFrom.current = null)}>
        {slides.map((slide, i) => (
          <div
            key={slide.key}
            className={styles.featured__slide}
            role="group"
            aria-roledescription={t("slide")}
            aria-label={t("slideOf", { index: i + 1, count })}
            data-active={i === current}
            inert={i !== current}
          >
            {slide.node}
          </div>
        ))}
      </div>

      <div className={styles.featured__controls}>
        <div className={styles.featured__pills} role="group" aria-label={t("chooseFeatured")}>
          {slides.map((slide, i) => (
            <button
              key={slide.key}
              type="button"
              className={styles.featured__pill}
              aria-label={t("showFeatured", { name: slide.name })}
              aria-current={i === current}
              onClick={() => go(i, true)}
            >
              <span className={styles.featured__fill} onAnimationEnd={() => i === current && go(i + 1, false)} />
            </button>
          ))}
        </div>
        <button type="button" className={styles.featured__pause} aria-label={paused ? t("playFeatured") : t("pauseFeatured")} aria-pressed={paused} onClick={() => setPaused((p) => !p)}>
          {paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
        </button>
      </div>

      <p className={styles.featured__status} role="status" aria-live="polite">
        {status}
      </p>
    </section>
  )
}
