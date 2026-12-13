"use client"

import { Disc3, Search, Users } from "lucide-react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"
import { useEffect, useId, useState, type FormEvent, type KeyboardEvent } from "react"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Field"
import { cx } from "@/lib/cx"
import { suggest, type SuggestEntry } from "@/lib/search/suggest"
import styles from "./TopBarSearch.module.scss"

// One fetch per page load, shared by every render; empty until it arrives (or if it fails).
let indexPromise: Promise<SuggestEntry[]> | null = null
const loadIndex = () =>
  (indexPromise ??= fetch("/suggest.json")
    .then((res) => (res.ok ? (res.json() as Promise<SuggestEntry[]>) : []))
    .catch(() => []))

// The one search (FR-014), with suggestions (ARIA combobox + listbox): bands and concerts open
// directly; "Search for …" (or Enter) searches the catalog. Typing only suggests: nothing runs until
// Enter or a pick. On the catalog the search keeps the other filters in the URL.
export function TopBarSearch() {
  const t = useTranslations("Nav")
  const tq = useTranslations("Quality")
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const listId = useId()
  const onCatalog = pathname === "/catalog"
  const urlQ = onCatalog ? (params.get("q") ?? "") : ""
  const [q, setQ] = useState(urlQ)
  const [seen, setSeen] = useState(urlQ)
  const [index, setIndex] = useState<SuggestEntry[]>([])
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  // Phones: the box is hidden behind a search button and opens across the top bar.
  const [opened, setOpened] = useState(false)

  useEffect(() => {
    if (opened) document.getElementById("topbar-search")?.focus()
  }, [opened])

  // The URL changed from elsewhere (a chip removed, Clear filters, leaving the catalog): follow it.
  if (urlQ !== seen) {
    setSeen(urlQ)
    setQ(urlQ)
  }

  const query = q.trim()
  const matches = open && query ? suggest(index, query) : []
  // Option 0 searches the catalog for the text; the rest open a band or a concert.
  const options = matches.length > 0 ? [null, ...matches] : []
  const expanded = options.length > 0

  const catalogUrl = (text: string) => {
    const next = new URLSearchParams(onCatalog ? params : undefined)
    next.delete("page")
    if (text) next.set("q", text)
    else next.delete("q")
    const s = next.toString()
    return s ? `/catalog?${s}` : "/catalog"
  }

  const searchCatalog = () => {
    const url = catalogUrl(query)
    if (onCatalog) router.replace(url, { scroll: false })
    else router.push(url)
  }

  const choose = (entry: SuggestEntry | null) => {
    setOpen(false)
    setActive(-1)
    setOpened(false)
    if (entry) {
      setQ("")
      router.push(entry.href)
    } else searchCatalog()
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    choose(expanded && active > 0 ? options[active] : null)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!expanded) {
        setOpen(true)
        return
      }
      event.preventDefault()
      const step = event.key === "ArrowDown" ? 1 : -1
      // -1 is the text box itself: past either end the highlight goes back there.
      setActive((i) => {
        const next = i + step
        return next >= options.length ? -1 : next < -1 ? options.length - 1 : next
      })
    } else if (event.key === "Escape" && expanded) {
      event.preventDefault()
      setOpen(false)
      setActive(-1)
    } else if (event.key === "Escape" && opened) {
      event.preventDefault()
      setOpened(false)
      // Back to the search button once it shows again.
      requestAnimationFrame(() => document.getElementById("topbar-search-toggle")?.focus())
    }
  }

  const optionId = (i: number) => `${listId}-${i}`

  return (
    <>
    <Button
      id="topbar-search-toggle"
      icon={Search}
      variant="ghost"
      size="lg"
      isRounded
      ariaLabel={t("search")}
      aria-expanded={opened}
      aria-controls="topbar-search-form"
      className={cx(styles["search-toggle"], opened && styles["search-toggle--hidden"])}
      onClick={() => setOpened(true)}
    />
    <form id="topbar-search-form" role="search" className={styles.search} data-open={String(opened)} onSubmit={submit}>
      <Search className={styles.search__icon} aria-hidden="true" />
      <Input
        id="topbar-search"
        type="search"
        role="combobox"
        aria-label={t("search")}
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-activedescendant={expanded && active >= 0 ? optionId(active) : undefined}
        placeholder={t("searchPlaceholder")}
        value={q}
        onChange={(e) => {
          setQ(e.target.value)
          setOpen(true)
          setActive(-1)
        }}
        onFocus={() => {
          loadIndex().then(setIndex)
          setOpen(true)
        }}
        onBlur={() => {
          setOpen(false)
          // Tapping away on a phone closes the box again (the text is kept).
          setOpened(false)
        }}
        onKeyDown={onKeyDown}
        autoComplete="off"
        enterKeyHint="search"
      />
      <ul id={listId} role="listbox" aria-label={t("suggestions")} className={styles.search__list} hidden={!expanded}>
        {options.map((entry, i) => (
          <li
            key={entry ? `${entry.kind}:${entry.href}:${entry.label}` : "all"}
            id={optionId(i)}
            role="option"
            aria-selected={i === active}
            className={styles.search__option}
            // Keep focus in the box (blur would close the list before the click lands).
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => choose(entry)}
          >
            {entry === null ? (
              <>
                <Search className={styles["search__option-icon"]} aria-hidden="true" />
                <span className={styles["search__option-label"]}>{t("suggestAll", { q: query })}</span>
              </>
            ) : (
              <>
                {entry.kind === "band" ? <Users className={styles["search__option-icon"]} aria-hidden="true" /> : <Disc3 className={styles["search__option-icon"]} aria-hidden="true" />}
                <span className={styles["search__option-text"]}>
                  <span className={styles["search__option-label"]}>{entry.label}</span>
                  <span className={styles["search__option-meta"]}>
                    {entry.kind === "band"
                      ? t("suggestBand", { count: entry.count ?? 0 })
                      : [
                          entry.artist,
                          entry.year,
                          entry.picture && tq(`resolution.${entry.picture}`),
                          entry.sound && (entry.sound === "atmos" || entry.sound === "dtsx" ? tq(entry.sound) : entry.sound),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                  </span>
                </span>
              </>
            )}
          </li>
        ))}
      </ul>
    </form>
    </>
  )
}
