"use client"

import { Play } from "lucide-react"
import { useTranslations } from "next-intl"
import { useRef, useState, useTransition } from "react"
import { playExtraInVlc } from "@/actions/play"
import { Button } from "@/components/ui/Button"
import { Section } from "@/components/ui/Section"
import styles from "./ConcertExtras.module.scss"

export type ExtraView = { id: string; name: string; seconds: number | null }

type ConcertExtrasProps = { extras: ExtraView[]; available: boolean }

function clock(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = Math.floor(seconds % 60)
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`
}

// A concert's extras (FR-002 rule 3a): its "Extras" / "Bonus" videos, each played on its own in VLC.
export function ConcertExtras({ extras, available }: ConcertExtrasProps) {
  const t = useTranslations("Concert")
  const tErr = useTranslations("Errors")
  const [message, setMessage] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const clearTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const play = (id: string) =>
    startTransition(async () => {
      if (clearTimer.current) clearTimeout(clearTimer.current)
      setMessage(null)
      const result = await playExtraInVlc(id)
      setMessage(result.ok ? t("playing") : tErr(result.error, result.values))
      if (result.ok) clearTimer.current = setTimeout(() => setMessage(null), 4000)
    })

  return (
    <Section id="extras" title={t("extras", { count: extras.length })}>
      <ol className={styles.extras}>
        {extras.map((e) => (
          <li key={e.id} className={styles.extras__row}>
            <Button icon={Play} ariaLabel={t("playExtra", { name: e.name })} size="sm" isRounded disabled={!available || pending} onClick={() => play(e.id)} />
            <span className={styles.extras__name}>{e.name}</span>
            <span className={styles.extras__length}>{e.seconds ? clock(e.seconds) : "—"}</span>
          </li>
        ))}
      </ol>
      {message && (
        <p className={styles.extras__note} aria-live="polite">
          {message}
        </p>
      )}
    </Section>
  )
}
