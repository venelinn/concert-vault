"use client"

import { useId, useState, type KeyboardEvent, type ReactNode } from "react"
import { Input } from "@/components/ui/Field"
import { normalizeText } from "@/lib/search/normalize"
import styles from "./Combobox.module.scss"

export type ComboOption = { value: string; meta?: string }

type ComboboxProps = {
  id: string
  label: ReactNode
  /** Accessible name of the suggestion list. */
  listLabel: string
  value: string
  options: ComboOption[]
  onChange: (value: string) => void
  /** The value is final: picked from the list, Enter, or focus left the box. */
  onCommit: (value: string) => void
  /** Escape with the list closed (e.g. undo the draft). */
  onEscape?: () => void
  placeholder?: string
  error?: ReactNode
  disabled?: boolean
  maxOptions?: number
  className?: string
}

/** Best matches first: starts with the text, then a word starts with it, then contains it. */
function filter(options: ComboOption[], text: string, max: number): ComboOption[] {
  const q = normalizeText(text)
  if (!q) return options.slice(0, max)
  const ranked: { o: ComboOption; rank: number }[] = []
  for (const o of options) {
    const v = normalizeText(o.value)
    if (v === q) continue
    const at = v.indexOf(q)
    if (at < 0) continue
    ranked.push({ o, rank: at === 0 ? 0 : v[at - 1] === " " ? 1 : 2 })
  }
  return ranked
    .sort((a, b) => a.rank - b.rank)
    .slice(0, max)
    .map((r) => r.o)
}

// Text box with suggestions (ARIA combobox + listbox, list autocomplete). Typing filters; arrows
// move; Enter or a click picks; leaving the box keeps what was typed. Free text is always allowed.
export function Combobox({ id, label, listLabel, value, options, onChange, onCommit, onEscape, placeholder, error, disabled, maxOptions = 8, className }: ComboboxProps) {
  const listId = useId()
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const matches = open && !disabled ? filter(options, value, maxOptions) : []
  const expanded = matches.length > 0
  const optionId = (i: number) => `${listId}-${i}`

  const pick = (option: ComboOption) => {
    setOpen(false)
    setActive(-1)
    onChange(option.value)
    onCommit(option.value)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault()
      if (!expanded) return setOpen(true)
      const step = event.key === "ArrowDown" ? 1 : -1
      setActive((i) => {
        const next = i + step
        return next >= matches.length ? -1 : next < -1 ? matches.length - 1 : next
      })
    } else if (event.key === "Enter") {
      event.preventDefault()
      if (expanded && active >= 0) pick(matches[active])
      else {
        setOpen(false)
        onCommit(value)
      }
    } else if (event.key === "Escape") {
      if (expanded) {
        event.preventDefault()
        setOpen(false)
        setActive(-1)
      } else onEscape?.()
    }
  }

  return (
    <div className={[styles.combo, className].filter(Boolean).join(" ")}>
      <Input
        id={id}
        label={label}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-activedescendant={expanded && active >= 0 ? optionId(active) : undefined}
        value={value}
        placeholder={placeholder}
        error={error}
        disabled={disabled}
        autoComplete="off"
        full
        onChange={(e) => {
          onChange(e.target.value)
          setOpen(true)
          setActive(-1)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          setOpen(false)
          setActive(-1)
          onCommit(value)
        }}
        onKeyDown={onKeyDown}
      />
      <ul id={listId} role="listbox" aria-label={listLabel} className={styles.combo__list} hidden={!expanded}>
        {matches.map((o, i) => (
          <li
            key={o.value}
            id={optionId(i)}
            role="option"
            aria-selected={i === active}
            className={styles.combo__option}
            // Keep focus in the box: a blur would commit the half-typed text before the click lands.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => pick(o)}
          >
            <span className={styles.combo__label}>{o.value}</span>
            {o.meta && <span className={styles.combo__meta}>{o.meta}</span>}
          </li>
        ))}
      </ul>
    </div>
  )
}
