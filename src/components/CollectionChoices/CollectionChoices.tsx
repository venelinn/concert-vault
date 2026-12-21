"use client"

import { useTranslations } from "next-intl"
import { useState, useTransition } from "react"
import { showCollection } from "@/actions/collections"
import { Switch } from "@/components/ui/Switch"
import type { Category } from "@/lib/collections/definitions"
import styles from "./CollectionChoices.module.scss"

export type CollectionChoice = { id: string; name: string; count: number; shown: boolean }

type CollectionChoicesProps = {
  groups: { category: Category; items: CollectionChoice[] }[]
}

// Settings → Collections (spec 012 US2): a switch per collection, by kind. What's on shows under
// Playlists here and on the TVs.
export function CollectionChoices({ groups }: CollectionChoicesProps) {
  const t = useTranslations("Collections")
  const [shown, setShown] = useState(() => new Map(groups.flatMap((g) => g.items.map((i) => [i.id, i.shown] as const))))
  const [, startTransition] = useTransition()

  const toggle = (id: string, on: boolean) => {
    setShown((m) => new Map(m).set(id, on))
    startTransition(async () => {
      const result = await showCollection({ id, shown: on })
      if (!result.ok) setShown((m) => new Map(m).set(id, !on))
    })
  }

  return (
    <div className={styles.choices}>
      {groups.map((g) => (
        <fieldset key={g.category} className={styles.choices__group}>
          <legend className={styles.choices__legend}>{t(`category.${g.category}`)}</legend>
          <div className={styles.choices__list}>
            {g.items.map((i) => (
              <Switch
                key={i.id}
                id={`collection-${i.id}`}
                label={i.name}
                description={t("count", { count: i.count })}
                checked={shown.get(i.id) ?? false}
                onChange={(e) => toggle(i.id, e.currentTarget.checked)}
              />
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  )
}
