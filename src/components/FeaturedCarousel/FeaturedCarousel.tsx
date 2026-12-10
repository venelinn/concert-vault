"use client"

import { Pause, Play } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useRef, useState, type ReactNode } from "react"
import styles from "./FeaturedCarousel.module.scss"

type FeaturedCarouselProps = {
  /** One HomeHero per featured concert. */
  slides: { key: string; name: string; node: ReactNode }[]
}

// "Featured tonight" on Home, like the Google TV hero (modern-web-guidance "carousel"): a natively
// scrollable track that snaps to one concert at a time (swipe, trackpad or the pills), advancing by
// itself. The pill of the shown concert is wider and fills up over the interval; when it's full the next
// concert slides in. Hovering, focusing inside or the pause button stops it, and so does reduced motion.
// The fill animation is the timer (9 s, in the SCSS), so a pause is just paused CSS.
export function FeaturedCarousel({ slides }: FeaturedCarouselProps) {
  const t = useTranslations("Home")
  const trackRef = useRef<HTMLDivElement>(null)
  const [current, setCurrent] = useState(0)
  const [paused, setPaused] = useState(false)
  const [status, setStatus] = useState("")
  /** The slide a click or the timer is scrolling to, so the pills follow the decision, not the scroll. */
  const target = useRef<number | null>(null)
  const userMoved = useRef(false)
  const count = slides.length

  // Reduced motion: nothing moves by itself.
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)")
    const sync = () => media.matches && setPaused(true)
    sync()
    media.addEventListener("change", sync)
    return () => media.removeEventListener("change", sync)
  }, [])

  // Which slide is in view: live while scrolling (one update per frame), announced once it settles.
  useEffect(() => {
    const track = trackRef.current
    if (!track) return
    let frame = 0
    const nearest = () => Math.round(track.scrollLeft / Math.max(1, track.clientWidth))
    const onScroll = () => {
      if (target.current !== null || frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        setCurrent(Math.min(count - 1, Math.max(0, nearest())))
      })
    }
    let settleTimer = 0
    const settle = () => {
      const index = Math.min(count - 1, Math.max(0, nearest()))
      if (target.current !== null && index !== target.current) return
      target.current = null
      setCurrent(index)
      if (userMoved.current) setStatus(t("featuredStatus", { index: index + 1, count, name: slides[index].name }))
      userMoved.current = false
    }
    const supportsEnd = "onscrollend" in window
    const onScrollForSettle = () => {
      window.clearTimeout(settleTimer)
      settleTimer = window.setTimeout(settle, 120)
    }
    track.addEventListener("scroll", onScroll, { passive: true })
    if (supportsEnd) track.addEventListener("scrollend", settle)
    else track.addEventListener("scroll", onScrollForSettle, { passive: true })
    // A swipe or trackpad scroll by the person counts as moving it themselves.
    const byHand = () => (userMoved.current = true)
    track.addEventListener("pointerdown", byHand)
    track.addEventListener("wheel", byHand, { passive: true })
    track.addEventListener("keydown", byHand)
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(settleTimer)
      track.removeEventListener("scroll", onScroll)
      track.removeEventListener("scrollend", settle)
      track.removeEventListener("scroll", onScrollForSettle)
      track.removeEventListener("pointerdown", byHand)
      track.removeEventListener("wheel", byHand)
      track.removeEventListener("keydown", byHand)
    }
  }, [count, slides, t])

  const go = (index: number, byPerson: boolean) => {
    const track = trackRef.current
    if (!track) return
    const next = (index + count) % count
    target.current = next
    userMoved.current = byPerson
    setCurrent(next)
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    // Wrapping from the last concert to the first jumps under a quick fade instead of rewinding past every slide.
    if (next === 0 && current === count - 1 && smooth) {
      track.dataset.wrapping = "true"
      window.setTimeout(() => {
        track.scrollTo({ left: 0, behavior: "instant" })
        delete track.dataset.wrapping
      }, 250)
      return
    }
    track.scrollTo({ left: next * track.clientWidth, behavior: smooth ? "smooth" : "instant" })
  }

  if (count === 0) return null
  if (count === 1) return <section aria-label={t("featured")}>{slides[0].node}</section>

  return (
    <section className={styles.featured} aria-roledescription={t("carousel")} aria-label={t("featured")} data-paused={paused}>
      <div ref={trackRef} className={styles.featured__track} tabIndex={0} role="group" aria-label={t("featuredSlides")}>
        {slides.map((slide, i) => (
          <div
            key={slide.key}
            className={styles.featured__slide}
            role="group"
            aria-roledescription={t("slide")}
            aria-label={t("slideOf", { index: i + 1, count })}
            data-active={i === current}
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
