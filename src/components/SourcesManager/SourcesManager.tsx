"use client"

import { FolderPlus, HardDrive } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useState } from "react"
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
  const router = useRouter()
  const [adding, setAdding] = useState(false)
  const isEmpty = sources.length === 0
  const syncing = status?.state === "running"

  return (
    <div className={styles.sources}>
      <div className={styles.sources__header}>
        <Heading as="h1" size="h1">
          {t("title")}
        </Heading>
        {!isEmpty && <Button icon={FolderPlus} label={t("add")} variant="secondary" onClick={() => setAdding(true)} />}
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
          <SyncPanel initial={status} />
          <div className={styles.sources__list}>
            {sources.map((s) => (
              <SourceCard key={s.id} source={s} syncing={syncing} />
            ))}
          </div>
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
