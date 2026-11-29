// Concert date helpers. Dates are `YYYY`, `YYYY-MM` or `YYYY-MM-DD` (data-model.md `concert.scanned_date`).

const DATE_RE = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/

export function isValidConcertDate(value: string | null | undefined): value is string {
  if (!value) return false
  const m = DATE_RE.exec(value)
  if (!m) return false
  const year = Number(m[1])
  if (year < 1900 || year > 2100) return false
  if (m[2] === undefined) return true
  const month = Number(m[2])
  if (month < 1 || month > 12) return false
  if (m[3] === undefined) return true
  const day = Number(m[3])
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return day >= 1 && day <= daysInMonth
}

export function isFullDate(value: string | null | undefined): boolean {
  return isValidConcertDate(value) && value.length === 10
}

/** Pads partial dates so they sort first within their period; null for unknown (data-model.md `concert.sort_date`). */
export function sortDate(value: string | null | undefined): string | null {
  if (!isValidConcertDate(value)) return null
  if (value.length === 4) return `${value}-00-00`
  if (value.length === 7) return `${value}-00`
  return value
}

export function yearOf(value: string | null | undefined): number | null {
  return isValidConcertDate(value) ? Number(value.slice(0, 4)) : null
}

export function decadeOf(value: string | null | undefined): number | null {
  const year = yearOf(value)
  return year === null ? null : Math.floor(year / 10) * 10
}

/** Builds a date string from parts, returning null if the result isn't a valid concert date. */
export function makeDate(year: number, month?: number, day?: number): string | null {
  const y = String(year).padStart(4, "0")
  let value = y
  if (month !== undefined) value += `-${String(month).padStart(2, "0")}`
  if (month !== undefined && day !== undefined) value += `-${String(day).padStart(2, "0")}`
  return isValidConcertDate(value) ? value : null
}
