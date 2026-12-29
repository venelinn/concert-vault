"use client"

import { FolderInput, Pencil, RefreshCw, Trash2 } from "lucide-react"
import { useFormatter, useNow, useTranslations } from "next-intl"
import { useState, useTransition } from "react"
import { relocateSource, removeSource, renameSource, setSourceHomeVideos, setSourceSidecars, type SourceSummary } from "@/actions/sources"
import { FolderPicker } from "@/components/FolderPicker"
import { InfoTip } from "@/components/InfoTip"
import { requestSync } from "@/components/SyncPanel"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Field"
import { Heading } from "@/components/ui/Heading"
import { Modal } from "@/components/ui/Modal"
import { Switch } from "@/components/ui/Switch"
import { Tooltip } from "@/components/ui/Tooltip"
import type { Err } from "@/lib/result"
import styles from "./SourceCard.module.scss"

type SourceCardProps = { source: SourceSummary; syncing: boolean }

export function SourceCard({ source, syncing }: SourceCardProps) {
  const t = useTranslations("Sources")
  const tErr = useTranslations("Errors")
  const format = useFormatter()
  // Starts from the request's `now` (same on server and client), then ticks every minute.
  const now = useNow({ updateInterval: 60_000 })
  const [dialog, setDialog] = useState<"rename" | "relocate" | "remove" | null>(null)
  const [name, setName] = useState(source.name)
  const [error, setError] = useState<Err | null>(null)
  const [impact, setImpact] = useState<{ concerts: number; withNotes: number } | null>(null)
  const [pending, startTransition] = useTransition()

  const close = () => {
    setDialog(null)
    setError(null)
  }

  const openRemove = () =>
    startTransition(async () => {
      const report = await removeSource({ id: source.id })
      if (report.ok) {
        setImpact({ concerts: report.concerts ?? 0, withNotes: report.withNotes ?? 0 })
        setDialog("remove")
      }
    })

  return (
    <article className={styles.card} aria-labelledby={`source-${source.id}-name`}>
      {/* Status · count, name, and the small tools (rename, change location, remove). */}
      <div className={styles.card__head}>
        <div className={styles.card__title}>
          <p className={styles.card__status} data-online={String(source.online)}>
            <span className={styles["card__status-label"]}>{source.online ? t("online") : t("offline")}</span>
            <span className={styles.card__count}>· {t(source.homeVideos ? "videos" : "concerts", { count: source.concerts })}</span>
          </p>
          <Heading as="h2" size="h3" id={`source-${source.id}-name`} className={styles.card__name}>
            {source.name}
          </Heading>
        </div>
        <div className={styles.card__tools}>
          <Tooltip label={t("rename")}>
            <Button icon={Pencil} ariaLabel={t("renameNamed", { name: source.name })} size="sm" variant="outline" isRounded onClick={() => setDialog("rename")} />
          </Tooltip>
          <Tooltip label={t("relocate")}>
            <Button icon={FolderInput} ariaLabel={t("openFolder", { name: source.name })} size="sm" variant="outline" isRounded onClick={() => setDialog("relocate")} />
          </Tooltip>
          <Tooltip label={t("remove")} align="end">
            <Button icon={Trash2} ariaLabel={t("removeNamed", { name: source.name })} size="sm" variant="outline" isRounded onClick={openRemove} disabled={pending} className={styles.card__remove} />
          </Tooltip>
        </div>
      </div>

      <p className={styles.card__where}>
        <span className={styles.card__path} title={source.path}>
          {source.path}
        </span>
        <span className={styles.card__when}>
          {source.lastSyncedAt ? t("lastSynced", { when: format.relativeTime(new Date(source.lastSyncedAt), now) }) : t("neverSyncedShort")}
        </span>
      </p>

      <div className={styles.card__foot}>
        <div className={styles.card__switches}>
          <Switch
            id={`sidecars-${source.id}`}
            label={t("sidecarsShort")}
            defaultChecked={source.writeSidecars}
            onChange={(e) => {
              const on = e.target.checked
              startTransition(async () => void (await setSourceSidecars({ id: source.id, on })))
            }}
          />
          {/* The icon sits beside the switch, not in its label, so opening it doesn't flip the switch. */}
          <div className={styles.card__switch}>
            <Switch
              id={`home-videos-${source.id}`}
              label={t("homeVideos")}
              defaultChecked={source.homeVideos}
              onChange={(e) => {
                const on = e.target.checked
                // A sync follows: in a Home videos folder each video is its own item (spec 018).
              startTransition(async () => {
                const result = await setSourceHomeVideos({ id: source.id, on })
                if (result.ok && source.online && !syncing) await requestSync(source.id)
              })
              }}
            />
            <InfoTip label={t("homeVideosAbout")}>{t("homeVideosDescription")}</InfoTip>
          </div>
        </div>
        <Button
          icon={RefreshCw}
          label={t("sync")}
          size="sm"
          variant="secondary"
          isRounded
          disabled={syncing || !source.online}
          onClick={() => startTransition(async () => void (await requestSync(source.id)))}
        />
      </div>

      <Modal
        id={`rename-${source.id}`}
        open={dialog === "rename"}
        onClose={close}
        title={t("renameTitle")}
        footer={
          <>
            <Button label={t("cancel")} variant="ghost" onClick={close} />
            <Button
              label={t("save")}
              variant="primary"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  const result = await renameSource({ id: source.id, name })
                  if (result.ok) close()
                  else setError(result)
                })
              }
            />
          </>
        }
      >
        <Input
          id={`rename-${source.id}-input`}
          label={t("nameLabel")}
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
          error={error ? tErr(error.error, error.values) : undefined}
          autoFocus
          full
        />
      </Modal>

      <FolderPicker
        id={`relocate-${source.id}`}
        open={dialog === "relocate"}
        title={t("relocateTitle", { name: source.name })}
        confirmLabel={t("relocateConfirm")}
        initialPath={source.online ? source.path : undefined}
        onClose={close}
        onConfirm={async (path) => {
          const result = await relocateSource({ id: source.id, path })
          if (!result.ok) return result
          close()
        }}
      />

      <Modal
        id={`remove-${source.id}`}
        open={dialog === "remove"}
        onClose={close}
        closedBy="closerequest"
        title={t("removeTitle", { name: source.name })}
        footer={
          <>
            <Button label={t("cancel")} variant="ghost" onClick={close} autoFocus />
            <Button
              label={t("removeConfirm")}
              variant="danger"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  const result = await removeSource({ id: source.id, confirm: true })
                  if (result.ok) close()
                })
              }
            />
          </>
        }
      >
        <p className={styles.card__warning}>
          {t("removeWarning", { concerts: impact?.concerts ?? 0, notes: impact?.withNotes ?? 0 })}
        </p>
      </Modal>
    </article>
  )
}
