"use client"

import { Layers } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { cx } from "@/lib/cx"
import { navigateWithMorph } from "@/lib/view-transition"
import { GeneratedPoster } from "../GeneratedPoster"
import { resolutionTone } from "@/lib/resolution-tone"
import styles from "./Poster.module.scss"

export type PosterArtwork = { id: string; version: string; placeholder: string }

type PosterProps = {
  href: string
  /** Accessible name of the link, e.g. "Radiohead, 1997-06-28, Glastonbury". */
  label: string
  artwork?: PosterArtwork | null
  generated: { artist: string; date?: string | null; venue?: string | null; paletteKey: string | null }
  badges?: { missing?: boolean; offline?: boolean; duplicates?: number; film?: boolean; clip?: boolean; home?: boolean }
  /** Best resolution label ("4K", "HD") shown in the corner, Netflix-style (FR-051). */
  qualityLabel?: string | null
  /** Raw resolution ("4K", "Full HD", "HD", "SD") so the corner label gets its tier colour. */
  resolution?: string | null
  /** Best sound label ("Atmos", "5.1", "Lossless") shown beside the resolution. */
  soundLabel?: string | null
  /** Number of concerts this card stands for (a band group): draws a stack and a count label. */
  stackCount?: number
  stackLabel?: string
  caption?: ReactNode
  /** A control over the poster's corner (e.g. My list). Rendered beside the link, never inside it. */
  action?: ReactNode
  /** Share played (0–1) for a concert in progress: a thin bar along the bottom edge. */
  progress?: number
  loading?: "lazy" | "eager"
  fetchPriority?: "high" | "low"
  id?: string
  describedBy?: string
}

// 2:3 poster card (FR-039, FR-043, SC-011): fixed box (no layout shift), blurred placeholder under
// the image, fade-in on load, and a generated poster whenever there is no artwork or it fails to load.
export function Poster({
  href,
  label,
  artwork,
  generated,
  badges,
  qualityLabel,
  resolution,
  soundLabel,
  stackCount,
  stackLabel,
  caption,
  action,
  progress,
  loading = "lazy",
  fetchPriority,
  id,
  describedBy,
}: PosterProps) {
  const t = useTranslations("Poster")
  const [failed, setFailed] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const imgRef = useRef<HTMLImageElement>(null)
  const frameRef = useRef<HTMLSpanElement>(null)
  const router = useRouter()

  // Server-rendered images can finish loading before React hydrates and attaches onLoad/onError,
  // so check the element's state once on mount (otherwise the poster stays faded out forever).
  useEffect(() => {
    const img = imgRef.current
    if (!img || !img.complete) return
    if (img.naturalWidth > 0) setLoaded(true)
    else setFailed(true)
  }, [])
  const showImage = Boolean(artwork) && !failed

  return (
    <div className={cx(styles.poster, Boolean(stackCount && stackCount > 1) && styles["poster--stack"])}>
      <Link
        href={href}
        className={styles.poster__link}
        aria-label={label}
        id={id}
        aria-describedby={describedBy}
        onClick={(event) => {
          // Concert posters morph into the detail backdrop; plain clicks only (new tab etc. stay native).
          if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
          if (!href.startsWith("/concerts/") || !frameRef.current) return
          if (navigateWithMorph(router, href, frameRef.current)) event.preventDefault()
        }}
      >
        {/* Ambient glow in the poster's own colours (its blurred placeholder), shown on hover/focus. */}
        {showImage && artwork && <img className={styles.poster__glow} src={artwork.placeholder} alt="" aria-hidden="true" />}
        <span ref={frameRef} className={styles.poster__frame} data-loaded={showImage ? String(loaded) : "true"}>
          {showImage && artwork ? (
            <>
              <img className={styles.poster__placeholder} src={artwork.placeholder} alt="" aria-hidden="true" />
              <img
                ref={imgRef}
                className={styles.poster__image}
                src={`/art/${artwork.id}/sm?v=${artwork.version}`}
                alt=""
                width={342}
                height={513}
                loading={loading}
                decoding="async"
                fetchPriority={fetchPriority}
                onLoad={() => setLoaded(true)}
                onError={() => setFailed(true)}
              />
            </>
          ) : (
            <GeneratedPoster {...generated} />
          )}
          <span className={styles.poster__sheen} aria-hidden="true" />
          {progress !== undefined && progress > 0 && (
            <progress className={styles.poster__progress} max={1} value={Math.min(1, progress)} aria-hidden="true" />
          )}
          {(qualityLabel || soundLabel) && (
            <span className={styles.poster__specs}>
              {qualityLabel && <span className={styles.poster__quality} data-resolution={resolutionTone(resolution)}>{qualityLabel}</span>}
              {soundLabel && <span className={styles.poster__sound}>{soundLabel}</span>}
            </span>
          )}
          {(badges?.film || badges?.clip || badges?.home || badges?.missing || badges?.offline || Boolean(badges?.duplicates) || Boolean(stackCount && stackCount > 1)) && (
            <span className={styles.poster__badges}>
              {/* A band group: just the number (the caption and the link's name already say "6 concerts"). */}
              {Boolean(stackCount && stackCount > 1) && (
                <span className={styles.poster__count} title={stackLabel} aria-hidden="true">
                  <Layers className={styles["poster__count-icon"]} />
                  {stackCount}
                </span>
              )}
              {badges?.film && <span className={styles.poster__badge}>{t("film")}</span>}
              {badges?.clip && <span className={styles.poster__badge}>{t("clip")}</span>}
              {badges?.home && <span className={styles.poster__badge}>{t("home")}</span>}
              {badges?.missing && <span className={cx(styles.poster__badge, styles["poster__badge--warning"])}>{t("missing")}</span>}
              {badges?.offline && <span className={styles.poster__badge}>{t("offline")}</span>}
              {Boolean(badges?.duplicates) && (
                <span className={styles.poster__badge}>{t("copies", { count: badges?.duplicates ?? 0 })}</span>
              )}
            </span>
          )}
        </span>
      </Link>
      {action && <div className={styles.poster__action}>{action}</div>}
      {caption && <div className={styles.poster__caption}>{caption}</div>}
    </div>
  )
}
