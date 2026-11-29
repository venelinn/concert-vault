"use client"

import { Search } from "lucide-react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"
import { useState, type FormEvent } from "react"
import { Input } from "@/components/ui/Field"
import styles from "./TopBarSearch.module.scss"

// Global search (FR-014): submits to the catalog, where results update as you type.
export function TopBarSearch() {
  const t = useTranslations("Nav")
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const [q, setQ] = useState(pathname === "/catalog" ? (params.get("q") ?? "") : "")

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const query = q.trim()
    router.push(query ? `/catalog?q=${encodeURIComponent(query)}` : "/catalog")
  }

  return (
    <form role="search" className={styles.search} onSubmit={submit}>
      <Search className={styles.search__icon} aria-hidden="true" />
      <Input id="topbar-search" type="search" aria-label={t("search")} placeholder={t("searchPlaceholder")} value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" enterKeyHint="search" />
    </form>
  )
}
