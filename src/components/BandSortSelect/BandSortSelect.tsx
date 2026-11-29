"use client"

import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { Select } from "@/components/ui/Field"
import type { BandSort } from "@/lib/db/bands"

export function BandSortSelect({ value }: { value: BandSort }) {
  const t = useTranslations("Bands")
  const router = useRouter()
  return (
    <Select
      id="band-sort"
      aria-label={t("sortLabel")}
      value={value}
      onChange={(e) => router.replace(e.target.value === "name" ? "/artists" : `/artists?sort=${e.target.value}`, { scroll: false })}
    >
      <option value="name">{t("sort.name")}</option>
      <option value="concerts">{t("sort.concerts")}</option>
      <option value="added">{t("sort.added")}</option>
    </Select>
  )
}
