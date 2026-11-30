"use client"

import { Archive, Database, Download, RotateCcw, Upload } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useRef, useState, useTransition } from "react"
import { importBackup } from "@/actions/backup"
import { SettingsGroup, SettingsRow } from "@/components/SettingsGroup"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Field"
import { Modal } from "@/components/ui/Modal"
import type { ImportProblem, ImportSummary } from "@/lib/backup/import"
import styles from "./BackupPanel.module.scss"

// Settings → Backup & export (FR-029–FR-032): JSON export, Postgres/Supabase export, JSON import.
export function BackupPanel({ canImport }: { canImport: boolean }) {
  const t = useTranslations("Backup")
  const tErr = useTranslations("Errors")
  const tCommon = useTranslations("Common")
  const router = useRouter()
  const form = useRef<HTMLFormElement>(null)
  const [summary, setSummary] = useState<ImportSummary | null>(null)
  const [problems, setProblems] = useState<ImportProblem[]>([])
  const [message, setMessage] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const submit = (confirm: boolean) =>
    startTransition(async () => {
      if (!form.current) return
      const data = new FormData(form.current)
      data.set("confirm", confirm ? "1" : "0")
      const result = await importBackup(data)
      if (!result.ok) {
        setSummary(null)
        setProblems("problems" in result ? result.problems : [])
        setMessage(tErr(result.error, result.values))
        return
      }
      setProblems([])
      if (result.imported) {
        setSummary(null)
        setMessage(t("imported", { count: result.summary.concerts }))
        router.refresh()
      } else {
        setMessage(null)
        setSummary(result.summary)
      }
    })

  return (
    <>
      <SettingsGroup id="export" icon={Archive} tone={4} title={t("exportTitle")} description={t("notice")}>
        <SettingsRow
          label={t("jsonLabel")}
          description={t("jsonDescription")}
          control={<Button icon={Download} label={t("download")} ariaLabel={t("downloadNamed", { name: t("jsonLabel") })} variant="secondary" href="/api/export" download />}
        />
        <SettingsRow
          label={t("postgresLabel")}
          description={t("postgresDescription")}
          control={<Button icon={Database} label={t("download")} ariaLabel={t("downloadNamed", { name: t("postgresLabel") })} variant="secondary" href="/api/export/postgres" download />}
        />
      </SettingsGroup>

      {canImport && (
        <SettingsGroup id="restore" icon={RotateCcw} tone={4} title={t("restoreTitle")} description={t("restoreDescription")}>
          <SettingsRow label={t("importLabel")} description={t("importDescription")}>
            <form
              ref={form}
              className={styles.backup__row}
              onSubmit={(e) => {
                e.preventDefault()
                submit(false)
              }}
            >
              <Input id="backup-file" name="file" type="file" accept="application/json,.json" aria-label={t("importLabel")} />
              <Button type="submit" icon={Upload} label={t("check")} variant="secondary" disabled={pending} />
            </form>
            {message && (
              <p className={styles.backup__message} aria-live="polite">
                {message}
              </p>
            )}
            {problems.length > 0 && (
              <ul className={styles.backup__problems}>
                {problems.slice(0, 10).map((p, i) => (
                  <li key={i}>{[t(`problem.${p.code}`), p.table, p.detail].filter(Boolean).join(" · ")}</li>
                ))}
              </ul>
            )}
          </SettingsRow>
        </SettingsGroup>
      )}

      <Modal
        id="backup-confirm"
        open={summary !== null}
        onClose={() => setSummary(null)}
        closedBy="closerequest"
        title={t("confirmTitle")}
        footer={
          <>
            <Button label={tCommon("cancel")} variant="ghost" onClick={() => setSummary(null)} autoFocus />
            <Button label={t("replace")} variant="danger" disabled={pending} onClick={() => submit(true)} />
          </>
        }
      >
        {summary && (
          <div className={styles.backup}>
            <p>{t("summary", { sources: summary.sources, concerts: summary.concerts, notes: summary.notes, artwork: summary.artwork })}</p>
            {summary.offlineSourcePaths.length > 0 && <p className={styles.backup__note}>{t("offline", { paths: summary.offlineSourcePaths.join(", ") })}</p>}
            <p>{t("replacesWarning")}</p>
          </div>
        )}
      </Modal>
    </>
  )
}
