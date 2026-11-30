"use client"

import { Check, CircleAlert, CircleCheck, FolderSync, Images, MicVocal, RefreshCw, Search, Ticket, X, type LucideIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useEffect, useState, useTransition, type FormEvent } from "react"
import { listArtwork, pickBand, pickConcertCover, refreshFromFiles, renameArtistEverywhere, renamePreview, searchBands, searchConcertCovers, type ArtworkOption } from "@/actions/fix"
import { ArtworkPicker } from "@/components/ArtworkPicker"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Field"
import { Modal } from "@/components/ui/Modal"
import type { FieldChange } from "@/lib/fix/local"
import type { ArtistCandidate, CoverCandidate } from "@/lib/online/providers"
import { cx } from "@/lib/cx"
import styles from "./FixModal.module.scss"

type Tab = "cover" | "band" | "artwork" | "files"
type Outcome = { ok: boolean; error?: string; values?: Record<string, string | number> } | void
const TAB_ICONS: Record<Tab, LucideIcon> = { cover: Ticket, band: MicVocal, artwork: Images, files: FolderSync }
type FixModalProps = { concertId: string; open: boolean; onClose: () => void; onlineEnabled: boolean; coverQuery: string; artist: string }

// Kodi-style "Fix details & artwork" (FR-044–FR-049): identify the concert cover, identify the band,
// choose/upload artwork, refresh from files, rename the artist everywhere.
export function FixModal({ concertId, open, onClose, onlineEnabled, coverQuery, artist }: FixModalProps) {
  const t = useTranslations("Fix")
  const tErr = useTranslations("Errors")
  const router = useRouter()
  const [tab, setTab] = useState<Tab>(onlineEnabled ? "cover" : "artwork")
  const [message, setMessage] = useState<{ text: string; kind: "done" | "error" } | null>(null)
  const done = (text: string) => setMessage({ text, kind: "done" })
  const fail = (text: string) => setMessage({ text, kind: "error" })
  const [pending, startTransition] = useTransition()

  const [coverQ, setCoverQ] = useState(coverQuery)
  const [covers, setCovers] = useState<CoverCandidate[] | null>(null)
  const [bandQ, setBandQ] = useState(artist)
  const [bands, setBands] = useState<ArtistCandidate[] | null>(null)
  const [art, setArt] = useState<ArtworkOption[]>([])
  const [renameTo, setRenameTo] = useState(artist)
  const [renameCount, setRenameCount] = useState<number | null>(null)
  const [changes, setChanges] = useState<FieldChange[] | null>(null)

  const run = (fn: () => Promise<Outcome>, doneText?: string) =>
    startTransition(async () => {
      const result = await fn()
      if (result && !result.ok) fail(tErr(result.error ?? "saveFailed", result.values))
      else {
        if (doneText) done(doneText)
        router.refresh()
      }
    })

  const loadArt = async () => {
    const r = await listArtwork(concertId)
    if (r.ok) setArt(r.options)
  }
  /** Artwork changes also reload the options, so "In use" moves right away. */
  const runArt = (fn: () => Promise<Outcome>, doneText?: string) =>
    run(async () => {
      const r = await fn()
      await loadArt()
      return r
    }, doneText)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    if (tab === "artwork") void listArtwork(concertId).then((r) => !cancelled && r.ok && setArt(r.options))
    if (tab === "files") void renamePreview(concertId).then((r) => !cancelled && r.ok && setRenameCount(r.count))
    return () => {
      cancelled = true
    }
  }, [open, tab, concertId])

  const searchCovers = (e: FormEvent) => {
    e.preventDefault()
    startTransition(async () => {
      const r = await searchConcertCovers({ concertId, query: coverQ })
      if (r.ok) setCovers(r.candidates)
      else fail(tErr(r.error, r.values))
    })
  }
  const searchBand = (e: FormEvent) => {
    e.preventDefault()
    startTransition(async () => {
      const r = await searchBands(bandQ)
      if (r.ok) setBands(r.candidates)
      else fail(tErr(r.error, r.values))
    })
  }

  const tabs: Tab[] = ["cover", "band", "artwork", "files"]

  return (
    <Modal id={`fix-${concertId}`} open={open} onClose={onClose} title={t("title")} size="xl">
      <div className={styles.fix}>
        <div className={styles.fix__tabs} role="group" aria-label={t("sections")}>
          {tabs.map((x) => (
            <Button
              key={x}
              icon={TAB_ICONS[x]}
              label={t(`tabs.${x}`)}
              size="sm"
              variant="ghost"
              aria-pressed={tab === x}
              className={styles.fix__tab}
              onClick={() => {
                setMessage(null)
                setTab(x)
              }}
            />
          ))}
        </div>
        <p className={cx(styles.fix__message, message && styles[`fix__message--${message.kind}`])} aria-live="polite">
          {message?.kind === "done" && <CircleCheck className={styles["fix__message-icon"]} aria-hidden="true" />}
          {message?.kind === "error" && <CircleAlert className={styles["fix__message-icon"]} aria-hidden="true" />}
          {message?.text}
        </p>

        {tab === "cover" &&
          (onlineEnabled ? (
            <div className={styles.fix__panel}>
              <form className={styles.fix__search} onSubmit={searchCovers}>
                <Input id="fix-cover-q" aria-label={t("coverSearch")} value={coverQ} onChange={(e) => setCoverQ(e.target.value)} full />
                <Button type="submit" icon={Search} label={t("search")} variant="secondary" disabled={pending} />
              </form>
              {covers && covers.length === 0 && <p className={styles.fix__note}>{t("noResults")}</p>}
              {covers && covers.length > 0 && (
                <ul className={styles.fix__covers}>
                  {covers.map((c) => (
                    <li key={`${c.provider}-${c.id}`} className={styles.fix__cover}>
                      {c.thumbUrl ? (
                        <img className={styles["fix__cover-img"]} src={`/api/online/thumb?url=${encodeURIComponent(c.thumbUrl)}`} alt="" loading="lazy" />
                      ) : (
                        <span className={styles["fix__cover-img"]} />
                      )}
                      <span className={styles.fix__info}>
                        <strong className={styles["fix__cover-title"]}>{c.title}</strong>
                        <span className={styles.fix__note}>{[c.year, t(`provider.${c.provider}`)].filter(Boolean).join(" · ")}</span>
                      </span>
                      <Button icon={Check} label={t("use")} size="sm" variant="secondary" full disabled={pending} onClick={() => run(() => pickConcertCover({ concertId, candidate: c }), t("coverSet"))} />
                    </li>
                  ))}
                </ul>
              )}
              <Button icon={X} label={t("noneCover")} variant="ghost" size="sm" disabled={pending} onClick={() => run(() => pickConcertCover({ concertId, candidate: null }), t("coverCleared"))} />
            </div>
          ) : (
            <p className={styles.fix__note}>{t("onlineOff")}</p>
          ))}

        {tab === "band" &&
          (onlineEnabled ? (
            <div className={styles.fix__panel}>
              <form className={styles.fix__search} onSubmit={searchBand}>
                <Input id="fix-band-q" aria-label={t("bandSearch")} value={bandQ} onChange={(e) => setBandQ(e.target.value)} full />
                <Button type="submit" icon={Search} label={t("search")} variant="secondary" disabled={pending} />
              </form>
              {bands && bands.length === 0 && <p className={styles.fix__note}>{t("noResults")}</p>}
              <ul className={styles.fix__results}>
                {bands?.map((b) => (
                  <li key={b.musicbrainzId} className={styles.fix__result}>
                    <span className={styles.fix__info}>
                      <strong>{b.name}</strong>
                      <span className={styles.fix__note}>{[b.disambiguation, b.type, b.country, b.lifeSpan].filter(Boolean).join(" · ")}</span>
                    </span>
                    <Button icon={Check} label={t("use")} size="sm" variant="secondary" disabled={pending} onClick={() => run(() => pickBand({ concertId, musicbrainzId: b.musicbrainzId }), t("bandSet"))} />
                  </li>
                ))}
              </ul>
              <Button icon={X} label={t("noneBand")} variant="ghost" size="sm" disabled={pending} onClick={() => run(() => pickBand({ concertId, musicbrainzId: null }), t("bandCleared"))} />
            </div>
          ) : (
            <p className={styles.fix__note}>{t("onlineOff")}</p>
          ))}

        {tab === "artwork" && (
          <ArtworkPicker concertId={concertId} options={art} onlineEnabled={onlineEnabled} pending={pending} run={runArt} onInvalid={fail} />
        )}

        {tab === "files" && (
          <div className={styles.fix__panel}>
            <Button
              icon={RefreshCw}
              label={t("refresh")}
              variant="secondary"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  const r = await refreshFromFiles(concertId)
                  if (!r.ok) return fail(tErr(r.error, r.values))
                  setChanges(r.changes)
                  router.refresh()
                })
              }
            />
            {changes && (
              <p className={styles.fix__note}>
                {changes.length === 0 ? t("noChanges") : changes.map((c) => `${t(`field.${c.field}`)}: ${c.before ?? "—"} → ${c.after ?? "—"}`).join(" · ")}
              </p>
            )}
            <form
              className={styles.fix__search}
              onSubmit={(e) => {
                e.preventDefault()
                run(async () => renameArtistEverywhere({ concertId, to: renameTo }), t("renamed"))
              }}
            >
              <Input id="fix-rename" label={t("renameLabel", { count: renameCount ?? 0 })} value={renameTo} onChange={(e) => setRenameTo(e.target.value)} full />
              <Button type="submit" label={t("rename")} variant="secondary" disabled={pending || !renameTo.trim()} />
            </form>
          </div>
        )}
      </div>
    </Modal>
  )
}
