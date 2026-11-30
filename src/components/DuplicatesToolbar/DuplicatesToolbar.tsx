"use client"

import { usePathname, useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/Button"
import { Select } from "@/components/ui/Field"
import styles from "./DuplicatesToolbar.module.scss"

type DuplicatesToolbarProps = { sources: { id: string; name: string }[]; sourceId: string | null; dismissed: boolean; count: number }

// Source filter and open / "not duplicates" switch for the Duplicates page (state in the URL).
export function DuplicatesToolbar({ sources, sourceId, dismissed, count }: DuplicatesToolbarProps) {
  const t = useTranslations("Duplicates")
  const router = useRouter()
  const pathname = usePathname()
  const go = (next: { source?: string | null; dismissed?: boolean }) => {
    const p = new URLSearchParams()
    const source = next.source === undefined ? sourceId : next.source
    if (source) p.set("source", source)
    if (next.dismissed ?? dismissed) p.set("dismissed", "1")
    const q = p.toString()
    router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false })
  }
  return (
    <div className={styles.toolbar}>
      <p className={styles.toolbar__count} aria-live="polite">
        {dismissed ? t("dismissedCount", { count }) : t("count", { count })}
      </p>
      {sources.length > 1 && (
        <Select id="dup-source" aria-label={t("sourceFilter")} value={sourceId ?? ""} onChange={(e) => go({ source: e.target.value || null })}>
          <option value="">{t("allSources")}</option>
          {sources.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
      )}
      <div className={styles.toolbar__switch} role="group" aria-label={t("view")}>
        <Button label={t("open")} size="sm" variant="ghost" aria-pressed={!dismissed} className={styles.toolbar__pill} onClick={() => go({ dismissed: false })} />
        <Button label={t("dismissed")} size="sm" variant="ghost" aria-pressed={dismissed} className={styles.toolbar__pill} onClick={() => go({ dismissed: true })} />
      </div>
    </div>
  )
}
