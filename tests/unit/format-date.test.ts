import { test } from "node:test"
import assert from "node:assert/strict"
import { formatConcertDate } from "../../src/lib/format-date.ts"

const fmt = { dateTime: (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en", o).format(d) }

test("concert dates read naturally and never shift a day", () => {
  assert.equal(formatConcertDate(fmt, "2023-05-25"), "May 25, 2023")
  assert.equal(formatConcertDate(fmt, "2023-05-25", "short"), "May 25, 2023")
  assert.equal(formatConcertDate(fmt, "1997-06"), "June 1997")
  assert.equal(formatConcertDate(fmt, "1997-06", "short"), "Jun 1997")
  assert.equal(formatConcertDate(fmt, "2001"), "2001")
  assert.equal(formatConcertDate(fmt, "1970-01-01"), "January 1, 1970")
  assert.equal(formatConcertDate(fmt, null), null)
})
