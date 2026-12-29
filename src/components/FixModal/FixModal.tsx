"use client"

import { Check, CircleAlert, CircleCheck, FolderSync, Images, MicVocal, RefreshCw, Search, Ticket, X, type LucideIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useFormatter, useTranslations } from "next-intl"
import { useEffect, useState, useTransition, type FormEvent } from "react"
import { joinConcerts, listJoins, splitConcert, type JoinView } from "@/actions/joins"
import { listArtwork, pickBand, pickConcertCover, refreshFromFiles, renameArtistEverywhere, renamePreview, searchBands, searchConcertCovers, type ArtworkOption } from "@/actions/fix"
import { ArtworkPicker } from "@/components/ArtworkPicker"
import { Button } from "@/components/ui/Button"
import { Input, Select } from "@/components/ui/Field"
import { Heading } from "@/components/ui/Heading"
import { Modal } from "@/components/ui/Modal"
import { Skeleton } from "@/components/ui/Skeleton"
import type { FieldChange } from "@/lib/fix/local"
import type { FilledDetail } from "@/lib/fix/match-details"
import { formatConcertDate } from "@/lib/format-date"
import type { ArtistCandidate, CoverCandidate } from "@/lib/online/providers"
import { cx } from "@/lib/cx"
import styles from "./FixModal.module.scss"

type Tab = "cover" | "band" | "artwork" | "files"

/** "Live in Wroclaw - Part 2.mp4" from its path in the source. */
const fileName = (relPath: string) => relPath.split("/").pop() ?? relPath
type Outcome = { ok: boolean; error?: string; values?: Record<string, string | number> } | void
const TAB_ICONS: Record<Tab, LucideIcon> = { cover: Ticket, band: MicVocal, artwork: Images, files: FolderSync }
type FixModalProps = {
  concertId: string
  open: boolean
  onClose: () => void
  onlineEnabled: boolean
  coverQuery: string
  artist: string
  /** The concert's title (or venue) and year, shown under the heading so it's clear what is being edited. */
  show?: string | null
  year?: string | null
  /** The tab it opens on (the backdrop queue opens Artwork). */
  initialTab?: Tab
}

// Kodi-style "Fix details & artwork" (FR-044–FR-049): identify the concert cover, identify the band,
// choose/upload artwork, refresh from files, rename the artist everywhere.
export function FixModal({ concertId, open, onClose, onlineEnabled, coverQuery, artist, show, year, initialTab }: FixModalProps) {
  const t = useTranslations("Fix")
  const tErr = useTranslations("Errors")
  const format = useFormatter()
  const router = useRouter()
  const [tab, setTab] = useState<Tab>(initialTab ?? (onlineEnabled ? "cover" : "artwork"))
  const [message, setMessage] = useState<{ text: string; kind: "done" | "error" } | null>(null)
  const done = (text: string) => setMessage({ text, kind: "done" })
  const fail = (text: string) => setMessage({ text, kind: "error" })
  const [pending, startTransition] = useTransition()
  /** What is in progress (a search, or the item being saved), for spinners and placeholders. */
  const [busy, setBusy] = useState<string | null>(null)

  const [coverQ, setCoverQ] = useState(coverQuery)
  const [covers, setCovers] = useState<CoverCandidate[] | null>(null)
  // Results whose picture didn't load (e.g. a MusicBrainz release with no art on the Cover Art Archive).
  const [broken, setBroken] = useState<ReadonlySet<string>>(new Set())
  // Only results with a picture to use; the ones that fail to load drop out.
  const shown = covers?.filter((c) => c.thumbUrl && !broken.has(`${c.provider}-${c.id}`)) ?? null
  const [bandQ, setBandQ] = useState(artist)
  const [bands, setBands] = useState<ArtistCandidate[] | null>(null)
  const [art, setArt] = useState<ArtworkOption[]>([])
  const [renameTo, setRenameTo] = useState(artist)
  const [renameCount, setRenameCount] = useState<number | null>(null)
  const [changes, setChanges] = useState<FieldChange[] | null>(null)
  const [joins, setJoins] = useState<JoinView | null>(null)
  const [joinId, setJoinId] = useState("")
  const [joinRole, setJoinRole] = useState<"part" | "extra">("part")

  const run = <R extends Outcome>(fn: () => Promise<R>, doneText?: string | ((result: R) => string), busyKey?: string) => {
    setBusy(busyKey ?? null)
    startTransition(async () => {
      const result = await fn()
      setBusy(null)
      if (result && !result.ok) fail(tErr(result.error ?? "saveFailed", result.values))
      else {
        if (doneText) done(typeof doneText === "function" ? doneText(result) : doneText)
        router.refresh()
      }
    })
  }

  /** "Poster updated and pinned. Also filled in: date May 2005 and city Tokyo." */
  const coverDone = (result: Outcome & { filled?: FilledDetail[] }) => {
    const filled = result?.filled ?? []
    if (!filled.length) return t("coverSet")
    const parts = filled.map((f) =>
      f.field === "date"
        ? t(f.from === "release" ? "filled.dateRelease" : "filled.date", { value: formatConcertDate(format, f.value) ?? f.value })
        : t(`filled.${f.field}`, { value: f.value }),
    )
    return t("coverFilled", { list: format.list(parts, { type: "conjunction" }) })
  }

  /** Runs a join or split, then lists the joins again. */
  const withJoins = async <R extends Outcome>(action: Promise<R>) => {
    const r = await action
    setJoinId("")
    const next = await listJoins(concertId)
    if (next.ok) setJoins(next)
    return r
  }

  const loadArt = async () => {
    const r = await listArtwork(concertId)
    if (r.ok) setArt(r.options)
  }
  /** Artwork changes also reload the options, so "In use" moves right away. */
  const runArt = (fn: () => Promise<Outcome>, doneText?: string, busyKey?: string) =>
    run(
      async () => {
        const r = await fn()
        await loadArt()
        return r
      },
      doneText,
      busyKey,
    )

  useEffect(() => {
    if (!open) return
    let cancelled = false
    if (tab === "artwork") void listArtwork(concertId).then((r) => !cancelled && r.ok && setArt(r.options))
    if (tab === "files") {
      void renamePreview(concertId).then((r) => !cancelled && r.ok && setRenameCount(r.count))
      void listJoins(concertId).then((r) => !cancelled && r.ok && setJoins(r))
    }
    return () => {
      cancelled = true
    }
  }, [open, tab, concertId])

  const searchCovers = (e: FormEvent) => {
    e.preventDefault()
    setMessage(null)
    setBusy("covers")
    startTransition(async () => {
      const r = await searchConcertCovers({ concertId, query: coverQ })
      setBusy(null)
      if (r.ok) {
        setBroken(new Set())
        setCovers(r.candidates)
      } else fail(tErr(r.error, r.values))
    })
  }
  const searchBand = (e: FormEvent) => {
    e.preventDefault()
    setMessage(null)
    setBusy("bands")
    startTransition(async () => {
      const r = await searchBands(bandQ)
      setBusy(null)
      if (r.ok) setBands(r.candidates)
      else fail(tErr(r.error, r.values))
    })
  }

  const tabs: Tab[] = ["cover", "band", "artwork", "files"]

  return (
    <Modal id={`fix-${concertId}`} open={open} onClose={onClose} title={t("title")}
      description={
        <>
          <strong className={styles.fix__subject}>{artist || t("unknownArtist")}</strong>
          {[show, year].filter(Boolean).map((part) => ` · ${part}`)}
        </>
      }
      size="xl"
    >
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
                <Button type="submit" icon={Search} label={busy === "covers" ? t("searching") : t("search")} variant="secondary" loading={busy === "covers"} disabled={pending} />
              </form>
              {busy === "covers" && (
                <div className={styles.fix__loading} role="status">
                  <p className={styles.fix__note}>{t("searchingCovers")}</p>
                  <ul className={styles.fix__covers} aria-hidden="true">
                    {Array.from({ length: 6 }, (_, i) => (
                      <li key={i} className={styles.fix__cover}>
                        <Skeleton shape="poster" />
                        <Skeleton shape="line" />
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {busy !== "covers" && shown && shown.length === 0 && <p className={styles.fix__note}>{t("noResults")}</p>}
              {busy !== "covers" && shown && shown.length > 0 && (
                <ul className={styles.fix__covers}>
                  {shown.map((c) => (
                    <li key={`${c.provider}-${c.id}`} className={styles.fix__cover}>
                      <img
                        className={styles["fix__cover-img"]}
                        src={`/api/online/thumb?url=${encodeURIComponent(c.thumbUrl ?? "")}`}
                        alt=""
                        loading="lazy"
                        onError={() => setBroken((prev) => new Set(prev).add(`${c.provider}-${c.id}`))}
                      />
                      <span className={styles.fix__info}>
                        <strong className={styles["fix__cover-title"]}>{c.title}</strong>
                        <span className={styles.fix__note}>{[c.year, t(`provider.${c.provider}`)].filter(Boolean).join(" · ")}</span>
                      </span>
                      <Button
                        icon={Check}
                        label={busy === `cover:${c.id}` ? t("saving") : t("use")}
                        size="sm"
                        variant="secondary"
                        full
                        loading={busy === `cover:${c.id}`}
                        disabled={pending}
                        onClick={() => run(() => pickConcertCover({ concertId, candidate: c }), coverDone, `cover:${c.id}`)}
                      />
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
                <Button type="submit" icon={Search} label={busy === "bands" ? t("searching") : t("search")} variant="secondary" loading={busy === "bands"} disabled={pending} />
              </form>
              {busy === "bands" && (
                <div className={styles.fix__loading} role="status">
                  <p className={styles.fix__note}>{t("searchingBands")}</p>
                  <ul className={styles.fix__results} aria-hidden="true">
                    {Array.from({ length: 4 }, (_, i) => (
                      <li key={i} className={styles.fix__result}>
                        <span className={styles.fix__info}>
                          <Skeleton shape="line" />
                          <Skeleton shape="line" className={styles["fix__skeleton-short"]} />
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {busy !== "bands" && bands && bands.length === 0 && <p className={styles.fix__note}>{t("noResults")}</p>}
              <ul className={styles.fix__results}>
                {busy !== "bands" && bands?.map((b) => (
                  <li key={b.musicbrainzId} className={styles.fix__result}>
                    <span className={styles.fix__info}>
                      <strong>{b.name}</strong>
                      <span className={styles.fix__note}>{[b.disambiguation, b.type, b.country, b.lifeSpan].filter(Boolean).join(" · ")}</span>
                    </span>
                    <Button
                      icon={Check}
                      label={busy === `band:${b.musicbrainzId}` ? t("saving") : t("use")}
                      size="sm"
                      variant="secondary"
                      loading={busy === `band:${b.musicbrainzId}`}
                      disabled={pending}
                      onClick={() => run(() => pickBand({ concertId, musicbrainzId: b.musicbrainzId }), t("bandSet"), `band:${b.musicbrainzId}`)}
                    />
                  </li>
                ))}
              </ul>
              <Button icon={X} label={t("noneBand")} variant="ghost" size="sm" disabled={pending} onClick={() => run(() => pickBand({ concertId, musicbrainzId: null }), t("bandCleared"))} />
            </div>
          ) : (
            <p className={styles.fix__note}>{t("onlineOff")}</p>
          ))}

        {tab === "artwork" && (
          <ArtworkPicker concertId={concertId} options={art} onlineEnabled={onlineEnabled} pending={pending} busy={busy} run={runArt} onInvalid={fail} />
        )}

        {tab === "files" && (
          <div className={styles.fix__panel}>
            <Button
              icon={RefreshCw}
              label={busy === "refresh" ? t("refreshing") : t("refresh")}
              variant="secondary"
              loading={busy === "refresh"}
              disabled={pending}
              onClick={() => {
                setBusy("refresh")
                startTransition(async () => {
                  const r = await refreshFromFiles(concertId)
                  setBusy(null)
                  if (!r.ok) return fail(tErr(r.error, r.values))
                  setChanges(r.changes)
                  router.refresh()
                })
              }}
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
                run(async () => renameArtistEverywhere({ concertId, to: renameTo }), t("renamed"), "rename")
              }}
            >
              <Input id="fix-rename" label={t("renameLabel", { count: renameCount ?? 0 })} value={renameTo} onChange={(e) => setRenameTo(e.target.value)} full />
              <Button type="submit" label={busy === "rename" ? t("saving") : t("rename")} variant="secondary" loading={busy === "rename"} disabled={pending || !renameTo.trim()} />
            </form>
            {joins && (joins.members.length > 0 || joins.candidates.length > 0) && (
              <section className={styles.fix__join} aria-labelledby="fix-join-heading">
                <Heading as="h3" size="h5" id="fix-join-heading">
                  {t("join.heading")}
                </Heading>
                <p className={styles.fix__note}>{t("join.intro")}</p>
                {joins.members.length > 0 && (
                  <ul className={styles.fix__joined} aria-label={t("join.joined")}>
                    {joins.members.map((m) => (
                      <li key={m.relPath} className={styles["fix__joined-item"]}>
                        <span className={styles["fix__joined-name"]}>{fileName(m.relPath)}</span>
                        <span className={styles.fix__note}>{t(m.role === "part" ? "join.rolePart" : "join.roleExtra")}</span>
                        <Button
                          label={t("join.split")}
                          variant="ghost"
                          size="sm"
                          loading={busy === `split-${m.relPath}`}
                          disabled={pending}
                          onClick={() => run(async () => withJoins(splitConcert({ concertId, memberRelPath: m.relPath })), t("join.splitDone"), `split-${m.relPath}`)}
                        />
                      </li>
                    ))}
                  </ul>
                )}
                {joins.candidates.length > 0 && (
                  <form
                    className={styles.fix__search}
                    onSubmit={(e) => {
                      e.preventDefault()
                      if (!joinId) return
                      run(async () => withJoins(joinConcerts({ concertId, memberId: joinId, role: joinRole })), t("join.done"), "join")
                    }}
                  >
                    <Select id="fix-join-pick" label={t("join.pick")} value={joinId} onChange={(e) => setJoinId(e.target.value)} full>
                      <option value="">{t("join.choose")}</option>
                      {joins.candidates.map((c) => (
                        <option key={c.id} value={c.id}>
                          {fileName(c.relPath)}
                        </option>
                      ))}
                    </Select>
                    <Select id="fix-join-role" label={t("join.as")} value={joinRole} onChange={(e) => setJoinRole(e.target.value === "extra" ? "extra" : "part")}>
                      <option value="part">{t("join.rolePart")}</option>
                      <option value="extra">{t("join.roleExtra")}</option>
                    </Select>
                    <Button type="submit" label={busy === "join" ? t("join.joining") : t("join.join")} variant="secondary" loading={busy === "join"} disabled={pending || !joinId} />
                  </form>
                )}
              </section>
            )}
          </div>
        )}
      </div>
    </Modal>
  )
}
