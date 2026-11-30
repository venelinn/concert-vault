"use client"

import { Combine, Search } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useMemo, useState, useTransition } from "react"
import { mergeBands } from "@/actions/bands"
import { BandAvatar, type BandCard } from "@/components/BandGrid"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Field"
import { Modal } from "@/components/ui/Modal"
import styles from "./MergeBandModal.module.scss"

type MergeBandModalProps = { from: BandCard; bands: BandCard[] }

const fold = (v: string) => v.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()

// "Same artist as…" (FR-063), like merging faces in Google Photos: pick the band this one really
// is; all its concerts move there (as artist corrections, so syncs keep them).
export function MergeBandModal({ from, bands }: MergeBandModalProps) {
  const t = useTranslations("MergeBands")
  const tErr = useTranslations("Errors")
  const tCommon = useTranslations("Common")
  const tBands = useTranslations("Bands")
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [target, setTarget] = useState<BandCard | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const others = useMemo(() => {
    const q = fold(query.trim())
    const list = bands.filter((b) => b.artistKey !== from.artistKey && (!q || fold(b.name).includes(q)))
    // Likely matches first: names sharing a word with this band.
    const words = new Set(fold(from.name).split(/\s+/).filter((w) => w.length > 2))
    return list.sort((a, b) => Number(fold(b.name).split(/\s+/).some((w) => words.has(w))) - Number(fold(a.name).split(/\s+/).some((w) => words.has(w))))
  }, [bands, from, query])

  const close = () => {
    setOpen(false)
    setTarget(null)
    setQuery("")
    setError(null)
  }

  return (
    <>
      <Button icon={Combine} label={t("open")} variant="overlay" size="sm" isRounded onClick={() => setOpen(true)} />
      <Modal
        id="merge-band"
        open={open}
        onClose={close}
        title={target ? t("confirmTitle") : t("title", { name: from.name })}
        size="lg"
        footer={
          target ? (
            <>
              <Button label={tCommon("cancel")} variant="ghost" onClick={() => setTarget(null)} />
              <Button
                icon={Combine}
                label={t("combine")}
                variant="primary"
                disabled={pending}
                onClick={() =>
                  startTransition(async () => {
                    const r = await mergeBands({ fromKey: from.artistKey, toKey: target.artistKey })
                    if (!r.ok) return setError(tErr(r.error, r.values))
                    close()
                    router.push(r.href)
                  })
                }
              />
            </>
          ) : undefined
        }
      >
        {target ? (
          <div className={styles.merge}>
            <div className={styles.merge__pair}>
              <BandAvatar band={from} size="sm" />
              <span className={styles.merge__arrow} aria-hidden="true">→</span>
              <BandAvatar band={target} size="sm" />
            </div>
            <p>{t("confirmBody", { count: from.concerts, from: from.name, to: target.name })}</p>
            <p className={styles.merge__note}>{t("confirmNote")}</p>
            {error && <p className={styles.merge__error}>{error}</p>}
          </div>
        ) : (
          <div className={styles.merge}>
            <div className={styles.merge__search}>
              <Search className={styles.merge__icon} aria-hidden="true" />
              <Input id="merge-band-q" type="search" aria-label={t("search")} placeholder={t("search")} value={query} onChange={(e) => setQuery(e.target.value)} autoFocus full />
            </div>
            {others.length === 0 ? (
              <p className={styles.merge__note}>{t("noResults")}</p>
            ) : (
              <ul className={styles.merge__list}>
                {others.map((b) => (
                  <li key={b.artistKey}>
                    <Button
                      variant="ghost"
                      full
                      className={styles.merge__option}
                      onClick={() => setTarget(b)}
                      label={
                        <span className={styles.merge__row}>
                          <BandAvatar band={b} size="sm" />
                          <span className={styles.merge__name}>
                            <strong>{b.name}</strong>
                            <span className={styles.merge__note}>{tBands("concerts", { count: b.concerts })}</span>
                          </span>
                        </span>
                      }
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Modal>
    </>
  )
}
