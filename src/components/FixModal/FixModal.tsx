"use client"

import { Check, ImagePlus, Link2, RefreshCw, Search, Trash2, X } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useEffect, useState, useTransition, type FormEvent } from "react"
import {
  artworkFromUrl,
  chooseArtwork,
  listArtwork,
  pickBand,
  pickConcertCover,
  refreshFromFiles,
  removeArtwork,
  renameArtistEverywhere,
  renamePreview,
  searchBands,
  searchConcertCovers,
  uploadArtwork,
  type ArtworkOption,
} from "@/actions/fix"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Field"
import { Modal } from "@/components/ui/Modal"
import type { FieldChange } from "@/lib/fix/local"
import type { ArtistCandidate, CoverCandidate } from "@/lib/online/providers"
import styles from "./FixModal.module.scss"

type Tab = "cover" | "band" | "artwork" | "files"
type FixModalProps = { concertId: string; open: boolean; onClose: () => void; onlineEnabled: boolean; coverQuery: string; artist: string }

// Kodi-style "Fix details & artwork" (FR-044–FR-049): identify the concert cover, identify the band,
// choose/upload artwork, refresh from files, rename the artist everywhere.
export function FixModal({ concertId, open, onClose, onlineEnabled, coverQuery, artist }: FixModalProps) {
  const t = useTranslations("Fix")
  const tErr = useTranslations("Errors")
  const router = useRouter()
  const [tab, setTab] = useState<Tab>(onlineEnabled ? "cover" : "artwork")
  const [message, setMessage] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const [coverQ, setCoverQ] = useState(coverQuery)
  const [covers, setCovers] = useState<CoverCandidate[] | null>(null)
  const [bandQ, setBandQ] = useState(artist)
  const [bands, setBands] = useState<ArtistCandidate[] | null>(null)
  const [art, setArt] = useState<ArtworkOption[]>([])
  const [url, setUrl] = useState("")
  const [role, setRole] = useState<"poster" | "backdrop">("poster")
  const [renameTo, setRenameTo] = useState(artist)
  const [renameCount, setRenameCount] = useState<number | null>(null)
  const [changes, setChanges] = useState<FieldChange[] | null>(null)

  const run = (fn: () => Promise<{ ok: boolean; error?: string; values?: Record<string, string | number> } | void>, done?: string) =>
    startTransition(async () => {
      const result = await fn()
      if (result && !result.ok) setMessage(tErr(result.error ?? "saveFailed", result.values))
      else {
        if (done) setMessage(done)
        router.refresh()
      }
    })

  const loadArt = async () => {
    const r = await listArtwork(concertId)
    if (r.ok) setArt(r.options)
  }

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
      else setMessage(tErr(r.error, r.values))
    })
  }
  const searchBand = (e: FormEvent) => {
    e.preventDefault()
    startTransition(async () => {
      const r = await searchBands(bandQ)
      if (r.ok) setBands(r.candidates)
      else setMessage(tErr(r.error, r.values))
    })
  }

  const tabs: Tab[] = ["cover", "band", "artwork", "files"]

  return (
    <Modal id={`fix-${concertId}`} open={open} onClose={onClose} title={t("title")} size="lg">
      <div className={styles.fix}>
        <div className={styles.fix__tabs} role="group" aria-label={t("sections")}>
          {tabs.map((x) => (
            <Button key={x} label={t(`tabs.${x}`)} size="sm" variant="ghost" aria-pressed={tab === x} className={styles.fix__tab} onClick={() => { setMessage(null); setTab(x) }} />
          ))}
        </div>
        {message && (
          <p className={styles.fix__message} aria-live="polite">
            {message}
          </p>
        )}

        {tab === "cover" &&
          (onlineEnabled ? (
            <div className={styles.fix__panel}>
              <form className={styles.fix__search} onSubmit={searchCovers}>
                <Input id="fix-cover-q" aria-label={t("coverSearch")} value={coverQ} onChange={(e) => setCoverQ(e.target.value)} full />
                <Button type="submit" icon={Search} label={t("search")} variant="secondary" disabled={pending} />
              </form>
              {covers && covers.length === 0 && <p className={styles.fix__note}>{t("noResults")}</p>}
              <ul className={styles.fix__results}>
                {covers?.map((c) => (
                  <li key={`${c.provider}-${c.id}`} className={styles.fix__result}>
                    {c.thumbUrl ? (
                      <img className={styles.fix__thumb} src={`/api/online/thumb?url=${encodeURIComponent(c.thumbUrl)}`} alt="" loading="lazy" />
                    ) : (
                      <span className={styles.fix__thumb} />
                    )}
                    <span className={styles.fix__info}>
                      <strong>{c.title}</strong>
                      <span className={styles.fix__note}>{[c.year, t(`provider.${c.provider}`)].filter(Boolean).join(" · ")}</span>
                      {c.overview && <span className={styles.fix__overview}>{c.overview}</span>}
                    </span>
                    <Button icon={Check} label={t("use")} size="sm" variant="secondary" disabled={pending} onClick={() => run(() => pickConcertCover({ concertId, candidate: c }), t("coverSet"))} />
                  </li>
                ))}
              </ul>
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
          <div className={styles.fix__panel}>
            <ul className={styles.fix__art}>
              {art.map((a) => (
                <li key={a.id} className={styles.fix__artItem} data-chosen={String(a.chosen)}>
                  <img src={`/art/${a.id}/sm?v=${a.version}`} alt="" className={styles.fix__artImg} data-role={a.role} loading="lazy" />
                  <span className={styles.fix__note}>{[t(`origin.${a.origin}`), t(`role.${a.role}`), a.owner === "band" ? t("band") : null].filter(Boolean).join(" · ")}</span>
                  {a.role !== "logo" && (
                    <Button
                      label={a.chosen ? t("chosen") : t(a.role === "poster" ? "useAsPoster" : "useAsBackdrop")}
                      size="sm"
                      variant="ghost"
                      disabled={pending}
                      onClick={() => run(async () => { const r = await chooseArtwork({ concertId, role: a.role as "poster" | "backdrop", artworkId: a.chosen ? null : a.id }); await loadArt(); return r })}
                    />
                  )}
                  {a.removable && <Button icon={Trash2} ariaLabel={t("remove")} size="sm" variant="ghost" onClick={() => run(async () => { const r = await removeArtwork(a.id); await loadArt(); return r })} />}
                </li>
              ))}
            </ul>
            <div className={styles.fix__add}>
              <div className={styles.fix__tabs} role="group" aria-label={t("addAs")}>
                {(["poster", "backdrop"] as const).map((r) => (
                  <Button key={r} label={t(`role.${r}`)} size="sm" variant="ghost" aria-pressed={role === r} className={styles.fix__tab} onClick={() => setRole(r)} />
                ))}
              </div>
              <form
                className={styles.fix__search}
                onSubmit={(e) => {
                  e.preventDefault()
                  const fd = new FormData(e.currentTarget)
                  fd.set("concertId", concertId)
                  fd.set("role", role)
                  run(async () => { const r = await uploadArtwork(fd); await loadArt(); return r }, t("added"))
                }}
              >
                <Input id="fix-upload" name="file" type="file" accept="image/*" aria-label={t("upload")} full />
                <Button type="submit" icon={ImagePlus} label={t("upload")} variant="secondary" disabled={pending} />
              </form>
              {onlineEnabled && (
                <form
                  className={styles.fix__search}
                  onSubmit={(e) => {
                    e.preventDefault()
                    run(async () => { const r = await artworkFromUrl({ concertId, role, url }); await loadArt(); return r }, t("added"))
                  }}
                >
                  <Input id="fix-url" type="url" placeholder="https://…" aria-label={t("fromUrl")} value={url} onChange={(e) => setUrl(e.target.value)} full />
                  <Button type="submit" icon={Link2} label={t("fromUrl")} variant="secondary" disabled={pending || !url} />
                </form>
              )}
            </div>
          </div>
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
                  if (!r.ok) return setMessage(tErr(r.error, r.values))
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
