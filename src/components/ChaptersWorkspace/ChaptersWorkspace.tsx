"use client"

import { Check, CircleAlert, CircleCheck, Film, ListMusic, LoaderCircle, type LucideIcon } from "lucide-react"
import { usePathname, useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useCallback, useEffect, useRef, useState, useTransition } from "react"
import { adoptConvertedVideo, chaptersState, closeChapters, openChapters, refreshChapters, saveChapters } from "@/actions/chapters"
import { PlayButton } from "@/components/PlayButton"
import { Button } from "@/components/ui/Button"
import { Heading } from "@/components/ui/Heading"
import styles from "./ChaptersWorkspace.module.scss"

type ChaptersWorkspaceProps = {
  concertId: string
  /** The video this page is for; the concert's other videos are in `parts`. */
  video?: string
  /** Every video of the concert that can be chaptered. More than one (a concert on two discs) shows a switch. */
  parts?: { video: string; name: string }[]
  backHref: string
  frameTitle: string
  autoStart: boolean
}

type Tone = "busy" | "success" | "error"
type Message = { tone: Tone; text: string }
const TONE_ICON: Record<Tone, LucideIcon> = { busy: LoaderCircle, success: CircleCheck, error: CircleAlert }
// What the framed app and this page say to each other: "a draft is open", "open your write dialog".
// How long "Done" stays green after saving, before the page moves on: long enough to read.
const SAVED_PAUSE_MS = 1800
const APP = { ready: "concert-chapters:ready", embed: "concert-chapters:embed", written: "concert-chapters:written", converted: "concert-chapters:converted" }

// The concert-chapters app, shown as it is: Concert Vault starts it for this concert's video and
// frames its page. Drafting is heavy, so nothing starts until the owner asks (here, or with
// "Fix chapters" in Settings → Chapters). "Done" saves the chapters beside the video and leaves.
// A concert on several discs: each disc's video has its own chapters, so the page is for one of them
// and a switch at the top goes to the others (the page is mounted again for each, see `key` in the page).
export function ChaptersWorkspace({ concertId, video, parts = [], backHref, frameTitle, autoStart }: ChaptersWorkspaceProps) {
  const several = parts.length > 1
  const t = useTranslations("Chapters")
  const tErr = useTranslations("Errors")
  const router = useRouter()
  const pathname = usePathname()
  const [url, setUrl] = useState<string | null>(null)
  const [hasDraft, setHasDraft] = useState(false)
  const [phase, setPhase] = useState<"checking" | "idle" | "starting" | "open">("checking")
  const [message, setMessage] = useState<Message | null>(null)
  const [pending, startTransition] = useTransition()
  const [running, setRunning] = useState<"save" | null>(null)
  const [saved, setSaved] = useState(false)
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => void (savedTimer.current && clearTimeout(savedTimer.current)), [])
  const [draftOpen, setDraftOpen] = useState(false)
  // Kept from arrival: the address loses its "came from the list" mark once the work has started.
  const [returnHref] = useState(backHref)
  const frame = useRef<HTMLIFrameElement>(null)

  // The app tells us when its draft is on screen; only then can it write chapters into the video.
  useEffect(() => {
    if (!url) return
    const origin = new URL(url).origin
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== origin || e.source !== frame.current?.contentWindow) return
      if (e.data?.type === APP.ready) setDraftOpen(true)
      // It wrote chapters into the video: read them from the file, so the concert has its songs now.
      if (e.data?.type === APP.written) {
        void refreshChapters(concertId, video).then((result) => {
          if (result.ok && result.count > 0) setMessage({ tone: "success", text: t("adopted", { count: result.count }) })
        })
      }
      // It converted the video to MKV and the original went to the Trash: the concert plays the MKV now.
      if (e.data?.type === APP.converted && e.data.trashed === true && typeof e.data.from === "string" && typeof e.data.to === "string") {
        void adoptConvertedVideo(concertId, { from: e.data.from, to: e.data.to }, video).then((result) => {
          setMessage(result.ok ? { tone: "success", text: t("converted", { count: result.count }) } : { tone: "error", text: tErr(result.error, result.values) })
        })
      }
    }
    window.addEventListener("message", onMessage)
    return () => {
      window.removeEventListener("message", onMessage)
      setDraftOpen(false)
    }
  }, [url, concertId, video, t, tErr])

  // Leaving the page (any link) closes the app; there is nothing to remember to press.
  const opened = useRef(false)
  useEffect(() => {
    if (url) opened.current = true
  }, [url])
  useEffect(
    () => () => {
      if (opened.current) void closeChapters(concertId, video)
    },
    [concertId, video],
  )

  // The address of this page for one of the concert's videos (the plain address when there is only one).
  const partHref = (index: number) => (several && index >= 0 ? `${pathname}?part=${index + 1}` : pathname)

  const embed = () => {
    if (url) frame.current?.contentWindow?.postMessage({ type: APP.embed }, new URL(url).origin)
  }

  const start = useCallback(async () => {
    setPhase("starting")
    setMessage({ tone: "busy", text: t("starting") })
    const result = await openChapters(concertId, video).catch(() => null)
    if (result?.ok) {
      setUrl(result.url)
      setPhase("open")
      setMessage(null)
    } else {
      setPhase("idle")
      setMessage({ tone: "error", text: result ? tErr(result.error, result.values) : tErr("chaptersStartFailed") })
    }
  }, [concertId, video, t, tErr])

  // On arrival: show a session that is still open; start one only when asked to (?start=1).
  useEffect(() => {
    let current = true
    chaptersState(concertId, video)
      .then((state) => {
        if (!current) return
        if (state.ok) setHasDraft(state.hasDraft)
        if (state.ok && state.url) {
          setUrl(state.url)
          setPhase("open")
        } else if (autoStart) {
          // The request is used up: reloading the page must not start the work again.
          router.replace(partHref(parts.findIndex((p) => p.video === video)), { scroll: false })
          void start()
        } else if (state.ok && state.quick) {
          // Nothing heavy to wait for (a draft, or chapters that already have names): open it now.
          void start()
        } else setPhase("idle")
      })
      .catch(() => current && setPhase("idle"))
    return () => {
      current = false
    }
    // Once per concert: `autoStart` goes away with the address change above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [concertId])

  const save = () =>
    startTransition(async () => {
      setRunning("save")
      setMessage({ tone: "busy", text: t("saving") })
      try {
        const result = await saveChapters(concertId, video)
        setMessage(result.ok ? { tone: "success", text: t("saved", { count: result.count }) } : { tone: "error", text: tErr(result.error, result.values) })
        // Done: the button turns green for a moment, so the result is seen before anything moves. Then,
        // the video has its songs and is off the list: back to where the owner came from.
        // With several videos the owner stays, to go on to the next one.
        if (result.ok) {
          setSaved(true)
          savedTimer.current = setTimeout(() => {
            if (several) setSaved(false)
            else router.push(returnHref)
          }, SAVED_PAUSE_MS)
        }
      } finally {
        setRunning(null)
      }
    })

  const Icon = message ? TONE_ICON[message.tone] : null

  return (
    <div className={styles.workspace}>
      {several && (
        <div className={styles.workspace__parts} role="group" aria-label={t("parts.label")}>
          <span className={styles["workspace__parts-label"]} aria-hidden="true">
            {t("parts.label")}
          </span>
          {parts.map((part, index) => (
            <Button
              key={part.video}
              label={part.name}
              variant={part.video === video ? "tinted" : "outline"}
              size="sm"
              isRounded
              aria-pressed={part.video === video}
              disabled={pending}
              onClick={() => part.video !== video && router.push(partHref(index), { scroll: false })}
            />
          ))}
        </div>
      )}
      <div className={styles.workspace__bar}>
        {/* To check which recording this is, outside the frame. */}
        <PlayButton concertId={concertId} available />
        {/* Always mounted, so screen readers announce each new result. */}
        <span className={styles.workspace__note} data-tone={message?.tone} role="status">
          {message && Icon && (
            <>
              <Icon className={styles["workspace__note-icon"]} aria-hidden="true" />
              {message.text}
            </>
          )}
        </span>
        {/* The two ways to finish sit apart, at the end: the red-tinted one writes into the video (the usual last step), the quiet one keeps the video as it is. */}
        <div className={styles.workspace__finish}>
          <Button
            icon={saved ? CircleCheck : Check}
            label={t(saved ? "savedButton" : "save")}
            variant={saved ? "success" : "outline"}
            isRounded
            loading={running === "save"}
            disabled={(!url && !hasDraft) || pending}
            // Green and still: not dimmed like a disabled button, but a second press does nothing.
            onClick={saved ? undefined : save}
          />
          <Button icon={Film} label={t("embed")} variant="tinted" isRounded disabled={!draftOpen || pending || saved} onClick={embed} />
        </div>
      </div>
      <p className={styles.workspace__hint}>{t(several ? "hintParts" : "hint")}</p>
      {phase === "idle" && (
        <section className={styles.workspace__start} aria-labelledby="chapters-start-title">
          <Heading as="h2" size="h4" id="chapters-start-title">
            {t(hasDraft ? "start.titleDraft" : "start.title")}
          </Heading>
          <p className={styles["workspace__start-text"]}>{t(hasDraft ? "start.bodyDraft" : "start.body")}</p>
          <Button icon={ListMusic} label={t(hasDraft ? "start.buttonDraft" : "start.button")} variant="primary" isRounded onClick={() => void start()} />
        </section>
      )}
      {url && <iframe ref={frame} className={styles.workspace__frame} src={url} title={frameTitle} allow="autoplay; fullscreen" />}
    </div>
  )
}
