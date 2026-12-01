"use client"

import { HardDriveUpload, RefreshCw, Save } from "lucide-react"
import { useFormatter, useTranslations } from "next-intl"
import { useEffect, useState, useTransition } from "react"
import { getTvCatalogStatus, saveTvCatalog, updateTvCopy } from "@/actions/tvsync"
import { SettingsGroup, SettingsRow } from "@/components/SettingsGroup"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Field"
import { Switch } from "@/components/ui/Switch"
import type { PublishStatus } from "@/lib/tvsync/loop"
import styles from "./TvCatalog.module.scss"

type TvCatalogProps = {
  folder: string
  enabled: boolean
  status: PublishStatus
  /** Shares TVs can reach (SMB mounts and this Mac's shared folders), as examples for the folder. */
  shares: string[]
}

// Settings → TV → TV catalog (spec 003 FR-001, FR-002, FR-008): where the catalog for TVs is published,
// publishing on/off, "Update TV copy" and what happened last.
export function TvCatalog({ folder: initialFolder, enabled: initialEnabled, status: initialStatus, shares }: TvCatalogProps) {
  const t = useTranslations("TvCatalog")
  const tErr = useTranslations("Errors")
  const format = useFormatter()
  const [folder, setFolder] = useState(initialFolder)
  const [enabled, setEnabled] = useState(initialEnabled)
  const [status, setStatus] = useState(initialStatus)
  const [folderError, setFolderError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  // While publishing: check every 2 s, so the result shows without a reload.
  useEffect(() => {
    if (status.state !== "publishing") return
    const poll = setInterval(async () => {
      const r = await getTvCatalogStatus()
      if (r.ok) setStatus(r.status)
    }, 2000)
    return () => clearInterval(poll)
  }, [status.state])

  const save = (next: { folder: string; enabled: boolean }) =>
    startTransition(async () => {
      setFolderError(null)
      const r = await saveTvCatalog(next)
      if (r.ok) setStatus(r.status)
      else {
        setFolderError(tErr(r.error))
        setEnabled(initialEnabled)
      }
    })

  const update = () =>
    startTransition(async () => {
      setStatus({ ...status, state: "publishing" })
      const r = await updateTvCopy()
      if (r.ok) setStatus(r.status)
    })

  const statusText =
    status.state === "publishing"
      ? t("publishing")
      : status.state === "error" && status.error
        ? `${tErr(status.error)}${status.detail ? ` (${status.detail})` : ""}`
        : status.lastAt
          ? t("published", { when: format.relativeTime(new Date(status.lastAt)), concerts: status.concerts, files: status.files })
          : enabled
            ? t("notYet")
            : t("off")

  return (
    <SettingsGroup id="tv-catalog" icon={HardDriveUpload} tone={6} title={t("title")} description={t("description")}>
      <SettingsRow
        label={t("folderLabel")}
        description={shares.length ? t("folderHint", { examples: shares.slice(0, 3).join(", ") }) : t("folderHintNone")}
        control={<Button icon={Save} label={t("save")} variant="secondary" disabled={pending || folder.trim() === initialFolder} onClick={() => save({ folder, enabled })} />}
      >
        <Input
          id="tv-catalog-folder"
          label={t("folderLabel")}
          placeholder="/Volumes/ConcertVaultTV"
          value={folder}
          onChange={(e) => setFolder(e.target.value)}
          error={folderError ?? undefined}
          autoComplete="off"
          spellCheck={false}
          full
        />
      </SettingsRow>

      <SettingsRow>
        <Switch
          id="tv-catalog-publish"
          label={t("publishLabel")}
          description={t("publishDescription")}
          checked={enabled}
          disabled={pending || !folder.trim()}
          onChange={(e) => {
            const next = e.target.checked
            setEnabled(next)
            save({ folder, enabled: next })
          }}
        />
      </SettingsRow>

      <SettingsRow
        label={t("statusLabel")}
        control={<Button icon={RefreshCw} label={t("update")} variant="secondary" loading={status.state === "publishing"} disabled={!enabled || pending || status.state === "publishing"} onClick={update} />}
      >
        <p className={styles.catalog__status} role="status" data-state={status.state}>
          {statusText}
        </p>
      </SettingsRow>
    </SettingsGroup>
  )
}
