"use client"

import { Combine, X } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useTransition } from "react"
import { mergeBands, notTheSameArtist } from "@/actions/bands"
import { BandAvatar, type BandCard } from "@/components/BandGrid"
import { Button } from "@/components/ui/Button"
import { Section } from "@/components/ui/Section"
import styles from "./MergeSuggestions.module.scss"

type MergeSuggestionsProps = { pairs: { from: BandCard; to: BandCard }[] }

// "Same artist?" suggestions (FR-063), like Google Photos' "Same or different person?".
export function MergeSuggestions({ pairs }: MergeSuggestionsProps) {
  const t = useTranslations("MergeBands")
  const tBands = useTranslations("Bands")
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  if (pairs.length === 0) return null
  const act = (fn: () => Promise<unknown>) =>
    startTransition(async () => {
      await fn()
      router.refresh()
    })
  return (
    <Section id="merge-suggestions" title={t("suggestionsTitle")}>
      <ul className={styles.suggestions}>
        {pairs.map(({ from, to }) => (
          <li key={`${from.artistKey}>${to.artistKey}`} className={styles.suggestions__item}>
            <div className={styles.suggestions__pair}>
              <span className={styles.suggestions__band}>
                <BandAvatar band={from} size="sm" />
                <span>
                  <strong>{from.name}</strong>
                  <span className={styles.suggestions__meta}>{tBands("concerts", { count: from.concerts })}</span>
                </span>
              </span>
              <span className={styles.suggestions__arrow} aria-hidden="true">→</span>
              <span className={styles.suggestions__band}>
                <BandAvatar band={to} size="sm" />
                <span>
                  <strong>{to.name}</strong>
                  <span className={styles.suggestions__meta}>{tBands("concerts", { count: to.concerts })}</span>
                </span>
              </span>
            </div>
            <div className={styles.suggestions__actions}>
              <Button icon={Combine} label={t("combine")} size="sm" variant="primary" disabled={pending} onClick={() => act(() => mergeBands({ fromKey: from.artistKey, toKey: to.artistKey }))} />
              <Button icon={X} label={t("notSame")} size="sm" variant="ghost" disabled={pending} onClick={() => act(() => notTheSameArtist({ fromKey: from.artistKey, toKey: to.artistKey }))} />
            </div>
          </li>
        ))}
      </ul>
    </Section>
  )
}
