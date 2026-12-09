"use client"

import { Play } from "lucide-react"
import { useTranslations } from "next-intl"
import { useRef, useState, useTransition } from "react"
import { playInVlc } from "@/actions/play"
import { Button, type ButtonVariant } from "@/components/ui/Button"
import styles from "./PlayButton.module.scss"

type PlayButtonProps = { concertId: string; available: boolean; variant?: ButtonVariant }

// "Play in VLC" (FR-069): opens the concert's files in VLC on this Mac.
export function PlayButton({ concertId, available, variant = "primary" }: PlayButtonProps) {
  const t = useTranslations("Concert")
  const tErr = useTranslations("Errors")
  const [message, setMessage] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const clearTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const play = () =>
    startTransition(async () => {
      if (clearTimer.current) clearTimeout(clearTimer.current)
      setMessage(null)
      const result = await playInVlc(concertId)
      setMessage(result.ok ? t("playing") : tErr(result.error, result.values))
      // The app can't see VLC after handing the files over, so the confirmation is brief; errors stay.
      if (result.ok) clearTimer.current = setTimeout(() => setMessage(null), 4000)
    })

  return (
    <div className={styles.play}>
      <Button icon={Play} label={t("playInVlc")} variant={variant} isRounded disabled={!available || pending} onClick={play} />
      {(message || !available) && (
        <span className={styles.play__note} aria-live="polite">
          {message ?? t("playUnavailable")}
        </span>
      )}
    </div>
  )
}
