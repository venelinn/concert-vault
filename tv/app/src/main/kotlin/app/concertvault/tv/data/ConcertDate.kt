package app.concertvault.tv.data

import java.time.LocalDate
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale

/**
 * A concert date for people: the Mac stores "YYYY", "YYYY-MM" or "YYYY-MM-DD" (calendar dates, no time
 * zone). Full dates follow the TV's language ("Apr 11, 2006" / "11 Apr 2006"), a month reads "Apr 2006",
 * a year stays "2006". Anything else is shown as it is. Same rules as the web's `formatConcertDate`.
 */
object ConcertDate {
    private val PATTERN = Regex("""^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$""")

    fun pretty(value: String?, locale: Locale = Locale.getDefault()): String? {
        if (value.isNullOrBlank()) return null
        val m = PATTERN.matchEntire(value) ?: return value
        val (year, month, day) = m.destructured
        if (month.isEmpty()) return year
        return runCatching {
            if (day.isEmpty()) DateTimeFormatter.ofPattern("MMM yyyy", locale).format(YearMonth.of(year.toInt(), month.toInt()))
            else DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(locale).format(LocalDate.of(year.toInt(), month.toInt(), day.toInt()))
        }.getOrDefault(value)
    }
}

/** [ConcertDate.pretty] as an extension, for the "date · place" lines. */
fun String?.prettyDate(): String? = ConcertDate.pretty(this)
