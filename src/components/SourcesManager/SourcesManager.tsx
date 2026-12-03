"use client"

import { FolderPlus, HardDrive, Info, RefreshCw } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useState, useTransition } from "react"
import { addSource, type SourceSummary } from "@/actions/sources"
import { FolderPicker } from "@/components/FolderPicker"
import { SourceCard } from "@/components/SourceCard"
import { SyncPanel, requestSync } from "@/components/SyncPanel"
import { Button } from "@/components/ui/Button"
import { EmptyState } from "@/components/ui/EmptyState"
import { Heading } from "@/components/ui/Heading"
import type { SyncStatus } from "@/lib/scan/runner"
import styles from "./SourcesManager.module.scss"

type SourcesManagerProps = { sources: SourceSummary[]; status: SyncStatus | null }

// Sources screen (contracts/ui-screens.md "Sources"): add, list, sync, with first-run empty state (1.1).
export function SourcesManager({ sources, status }: SourcesManagerProps) {
  const t = useTranslations("Sources")
  const tSync = useTranslations("Sync")
  const router = useRouter()
  const [adding, setAdding] = useState(false)
  const [pending, startTransition] = useTransition()
  const isEmpty = sources.length === 0
  const syncing = status?.state === "running"

  return (
    <div className={styles.sources}>
      {/* Title and what this page is for; Sync all and Add source on the right (mock). */}
      <div className={styles.sources__header}>
        <div className={styles.sources__intro}>
          <Heading as="h1" size="h1">
            {t("title")}
          </Heading>
          <p className={styles.sources__lead}>{t("lead")}</p>
        </div>
        {!isEmpty && (
          <div className={styles.sources__actions}>
            <Button
              icon={RefreshCw}
              label={tSync("syncAll")}
              variant="secondary"
              isRounded
              disabled={syncing || pending}
              onClick={() => startTransition(async () => void (await requestSync()))}
            />
            <Button icon={FolderPlus} label={t("add")} variant="primary" isRounded onClick={() => setAdding(true)} />
          </div>
        )}
      </div>

      {isEmpty ? (
        <EmptyState
          icon={HardDrive}
          title={t("emptyTitle")}
          description={t("emptyDescription")}
          action={{ label: t("addFirst"), icon: FolderPlus, onClick: () => setAdding(true), variant: "primary" }}
          bordered
        />
      ) : (
        <>
          <SyncPanel initial={status} showSyncAll={false} total={sources.reduce((n, s) => n + s.concerts, 0)} />
          <div className={styles.sources__list}>
            {sources.map((s) => (
              <SourceCard key={s.id} source={s} syncing={syncing} />
            ))}
          </div>
          {/* Said once here instead of in every card. */}
          <aside className={styles.sources__note}>
            <Info className={styles["sources__note-icon"]} aria-hidden="true" />
            <p>
              <strong>{t("sidecars")}</strong> {t("sidecarsDescription")}
            </p>
          </aside>
        </>
      )}

      <FolderPicker
        id="add-source"
        open={adding}
        title={t("addTitle")}
        confirmLabel={t("addConfirm")}
        withName
        onClose={() => setAdding(false)}
        onConfirm={async (path, name) => {
          const result = await addSource({ path, name })
          if (!result.ok) return result
          setAdding(false)
          // A new source is synced right away, on the owner's request (it was their action).
          await requestSync(result.sourceId)
          router.refresh()
        }}
      />
    </div>
  )
}
