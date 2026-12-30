package app.concertvault.tv.data.library.scan

import java.text.Normalizer
import java.time.YearMonth

// Port of src/lib/parse/name.ts and src/lib/parse/date.ts (spec 005 research S2).

data class ParsedName(
    val artist: String? = null,
    val date: String? = null,
    val venue: String? = null,
    val city: String? = null,
)

object ConcertDates {
    private val DATE_RE = Regex("^(\\d{4})(?:-(\\d{2})(?:-(\\d{2}))?)?$")

    fun isValid(value: String?): Boolean {
        val m = value?.let { DATE_RE.matchEntire(it) } ?: return false
        val year = m.groupValues[1].toInt()
        if (year < 1900 || year > 2100) return false
        val month = m.groups[2]?.value?.toInt() ?: return true
        if (month < 1 || month > 12) return false
        val day = m.groups[3]?.value?.toInt() ?: return true
        return day in 1..YearMonth.of(year, month).lengthOfMonth()
    }

    fun make(year: Int, month: Int? = null, day: Int? = null): String? {
        var value = year.toString().padStart(4, '0')
        if (month != null) value += "-" + month.toString().padStart(2, '0')
        if (month != null && day != null) value += "-" + day.toString().padStart(2, '0')
        return value.takeIf { isValid(it) }
    }
}

object ParseName {
    private val TAPER_RE = Regex("^([a-z]{2,5})(\\d{2})[-._](\\d{2})[-._](\\d{2})", RegexOption.IGNORE_CASE)
    private val FULL_RE = Regex("(?<!\\d)(\\d{4})[-._/](\\d{2})[-._/](\\d{2})(?!\\d)")
    private val DMY_RE = Regex("(?<!\\d)(\\d{1,2})[-._/](\\d{1,2})[-._/](\\d{4})(?!\\d)")
    private val MONTH_RE = Regex("(?<!\\d)(\\d{4})[-._/](\\d{2})(?![-._/]?\\d)")
    private val YEAR_RE = Regex("(?<!\\d)(19[4-9]\\d|20[0-4]\\d)(?!\\d)")
    private val SCENE_TAIL_RE = Regex(
        "[\\s.\\-_\\[(]+(?:\\d{3,4}p|hdtv\\w*|blu-?ray|bdrip|brrip|web-?dl|webrip|x26[45]|h\\.?26[45]|hevc|remux|uhd|dvdrip|ac3|dts(?:-hd)?)\\b.*$",
        RegexOption.IGNORE_CASE,
    )
    private val EDGE_JUNK = Regex("^[\\s\\-–—_,.:;|~()\\[\\]{}]+|[\\s\\-–—_,.:;|~(\\[{]+$")
    private val DASH = Regex("\\s[-–—]\\s")
    private val RELEASE_YEAR = Regex("[\\[(]\\s*\\d{4}\\s*[\\])]")
    private val DISC_MARKER = Regex("[\\s._-]*[(\\[]?\\b(?:bd|cd|dvd|disc|disk|blu-?ray)[\\s._-]*\\d{1,2}[)\\]]?\\s*$", RegexOption.IGNORE_CASE)
    private val DISC_NUMBER = Regex("\\b(?:bd|cd|dvd|disc|disk|blu-?ray)[\\s._-]*(\\d{1,2})[)\\]]?\\s*$", RegexOption.IGNORE_CASE)

    private fun balanceBrackets(value: String): String {
        var v = value
        for ((open, close) in listOf('(' to ')', '[' to ']')) {
            val opens = v.count { it == open }
            val closes = v.count { it == close }
            if (closes > opens) v = v.replaceFirst(close.toString(), "")
            else if (opens > closes) v += close.toString().repeat(opens - closes)
        }
        return v
    }

    private fun clean(value: String): String? {
        val v = value
            .replace('_', ' ')
            .replace(Regex("\\(\\s*\\)|\\[\\s*]"), "")
            .replace(Regex("\\s+"), " ")
            .replace(EDGE_JUNK, "")
            .trim()
        val balanced = if (v.isNotEmpty()) balanceBrackets(v).replace(EDGE_JUNK, "").trim() else ""
        if (balanced.isEmpty() || Regex("^\\d{1,4}$").matches(balanced)) return null
        return balanced
    }

    /** "Lili.Ivanova.Arena.2022" → "Lili Ivanova Arena 2022". */
    private fun despaceDots(name: String): String {
        if (Regex("\\s").containsMatchIn(name) || !name.contains('.')) return name
        return name.replace(Regex("(?<=\\D)\\.|\\.(?=\\D)"), " ")
    }

    private data class DateMatch(val date: String, val index: Int, val length: Int)

    private fun findDate(name: String): DateMatch? {
        FULL_RE.find(name)?.let { m ->
            ConcertDates.make(m.groupValues[1].toInt(), m.groupValues[2].toInt(), m.groupValues[3].toInt())
                ?.let { return DateMatch(it, m.range.first, m.value.length) }
        }
        DMY_RE.find(name)?.let { m ->
            val a = m.groupValues[1].toInt()
            val b = m.groupValues[2].toInt()
            val (day, month) = if (b > 12) b to a else a to b
            ConcertDates.make(m.groupValues[3].toInt(), month, day)?.let { return DateMatch(it, m.range.first, m.value.length) }
        }
        MONTH_RE.find(name)?.let { m ->
            ConcertDates.make(m.groupValues[1].toInt(), m.groupValues[2].toInt())?.let { return DateMatch(it, m.range.first, m.value.length) }
        }
        YEAR_RE.find(name)?.let { m ->
            ConcertDates.make(m.groupValues[1].toInt())?.let { return DateMatch(it, m.range.first, m.value.length) }
        }
        return null
    }

    private fun splitVenueCity(value: String?): Pair<String?, String?> {
        if (value == null) return null to null
        val comma = value.lastIndexOf(',')
        if (comma == -1) return clean(value) to null
        return clean(value.substring(0, comma)) to clean(value.substring(comma + 1))
    }

    /** Parses a folder name, or a file name (its extension is ignored). */
    fun parse(rawName: String, isFile: Boolean = false): ParsedName {
        val name = (if (isFile) MediaTypes.stemOf(rawName) else rawName).trim()
        if (name.isEmpty()) return ParsedName()

        TAPER_RE.find(name)?.let { t ->
            val yy = t.groupValues[2].toInt()
            val year = if (yy >= 40) 1900 + yy else 2000 + yy
            ConcertDates.make(year, t.groupValues[3].toInt(), t.groupValues[4].toInt())?.let { return ParsedName(date = it) }
        }

        val tidy = SCENE_TAIL_RE.replaceFirst(despaceDots(name), "")
        val found = findDate(tidy)
        if (found == null) {
            val dash = DASH.find(tidy)?.range?.first ?: return ParsedName()
            return ParsedName(artist = clean(tidy.substring(0, dash)), venue = clean(tidy.substring(dash + 3)))
        }

        val before = clean(tidy.substring(0, found.index))
        val after = clean(tidy.substring(found.index + found.length).replace(RELEASE_YEAR, ""))

        if (before != null) {
            val dash = DASH.find(before)?.range?.first
            if (dash != null) {
                val artist = clean(before.substring(0, dash))
                val title = clean(before.substring(dash + 3))
                if (after != null) {
                    val (venue, city) = splitVenueCity(after)
                    return ParsedName(artist, found.date, venue, city)
                }
                return ParsedName(artist, found.date, title, null)
            }
            val (venue, city) = splitVenueCity(after)
            return ParsedName(before, found.date, venue, city)
        }

        if (after != null) {
            val dash = DASH.find(after)?.range?.first
            if (dash != null) {
                val (venue, city) = splitVenueCity(after.substring(dash + 3))
                return ParsedName(clean(after.substring(0, dash)), found.date, venue, city)
            }
            return ParsedName(after, found.date, null, null)
        }
        return ParsedName(date = found.date)
    }

    fun dateInFileName(fileName: String): String? = parse(fileName, true).date

    fun stripDiscMarker(value: String): String = DISC_MARKER.replaceFirst(value, "").trim()

    fun discNumber(value: String): Int? = DISC_NUMBER.find(value)?.groupValues?.get(1)?.toInt()

    /** src/lib/search/normalize.ts `normalizeText`. */
    fun normalizeText(value: String): String =
        Normalizer.normalize(value, Normalizer.Form.NFD)
            .replace(Regex("\\p{M}"), "")
            .lowercase()
            .replace(Regex("\\s+"), " ")
            .trim()
}
