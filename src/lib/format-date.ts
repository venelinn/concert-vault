// Human-friendly concert dates. Stored dates are "YYYY", "YYYY-MM" or "YYYY-MM-DD" (calendar dates,
// no time zone), so they are formatted in UTC to avoid shifting a day.

type DateOptions = { timeZone: string; year: "numeric"; month: "long" | "short"; day?: "numeric" }
// Structural type satisfied by next-intl's formatter (server and client) and by Intl in tests.
type DateFormatter = { dateTime: (value: Date, options: DateOptions) => string }

/** "May 25, 2023" / "May 2023" / "2023" (style "long"), or "May 25, 2023" with short months. */
export function formatConcertDate(format: DateFormatter, value: string | null | undefined, style: "long" | "short" = "long"): string | null {
  if (!value) return null
  const m = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(value)
  if (!m) return value
  const [, y, mo, d] = m
  if (!mo) return y
  const date = new Date(Date.UTC(Number(y), Number(mo) - 1, d ? Number(d) : 1))
  const month = style === "long" ? "long" : "short"
  return d
    ? format.dateTime(date, { timeZone: "UTC", year: "numeric", month, day: "numeric" })
    : format.dateTime(date, { timeZone: "UTC", year: "numeric", month })
}
