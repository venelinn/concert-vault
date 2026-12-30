package app.concertvault.tv.data.library.scan

// Port of the parts of src/lib/setlist.ts the TV scan needs (spec 005 research S2): OGM chapter files
// ("<video stem>.chapters.txt") and whether chapters name songs.

data class Chapter(val start: Double, val end: Double?, val title: String?)

object Setlist {
    /** "Chapter 01", "Епизод 02", "12", and chapters named after their own start time. */
    val GENERIC = Regex(
        "^(?:(?:chapter|chapitre|kapitel|capitulo|capítulo|capitolo|scene|track|episode|épisode|episodio|епизод|глава|part)?\\s*#?\\s*\\d{1,3}|\\d{1,2}:\\d{2}(?::\\d{2})?(?:[.,]\\d+)?)$",
        setOf(RegexOption.IGNORE_CASE),
    )
    private const val NFO_SETLIST_HEADING = "Setlist:"
    private val LINE = Regex("^CHAPTER(\\d+)(NAME)?=(.*)$", RegexOption.IGNORE_CASE)
    private val TIME = Regex("^(\\d+):(\\d{2}):(\\d{2})(?:[.,](\\d+))?$")

    fun parseOgmChapters(text: String, durationSeconds: Double? = null): List<Chapter> {
        val starts = linkedMapOf<String, Double>()
        val names = mutableMapOf<String, String>()
        for (line in text.split(Regex("\\r?\\n"))) {
            val m = LINE.matchEntire(line.trim()) ?: continue
            if (m.groupValues[2].isNotEmpty()) names[m.groupValues[1]] = m.groupValues[3].trim()
            else TIME.matchEntire(m.groupValues[3].trim())?.let { t ->
                val frac = t.groups[4]?.value?.let { "0.$it".toDouble() } ?: 0.0
                starts[m.groupValues[1]] = t.groupValues[1].toInt() * 3600.0 + t.groupValues[2].toInt() * 60 + t.groupValues[3].toInt() + frac
            }
        }
        val ordered = starts.entries.sortedBy { it.value }
        return ordered.mapIndexed { i, (n, start) ->
            Chapter(start, ordered.getOrNull(i + 1)?.value ?: durationSeconds, names[n]?.ifEmpty { null })
        }
    }

    fun isTitle(title: String?) = title != null && title.isNotBlank() && !GENERIC.matches(title.trim())

    private fun named(chapters: List<Chapter>): Boolean {
        val titled = chapters.count { it.title != null && !GENERIC.matches(it.title.trim()) }
        return chapters.size >= 3 && titled >= Math.ceil(chapters.size * 0.6).toInt()
    }

    /** Chapters that can name songs: real titles in most of them (≥ 3), or one titled chapter. */
    fun usableChapters(chapters: List<Chapter>): List<Chapter>? {
        if (named(chapters)) return chapters
        return if (chapters.size == 1 && isTitle(chapters[0].title)) chapters else null
    }

    private val TRACK_PREFIX = Regex("^\\s*(?:d\\d{1,2}\\s*)?t?(?:\\d{1,3}\\s*[.)\\-–—]+|0\\d\\s)\\s*", RegexOption.IGNORE_CASE)

    /** src/lib/setlist.ts trackTitle: "01. Love Will Set You Free .mkv" → "Love Will Set You Free". */
    fun trackTitle(fileName: String): String =
        fileName.substringAfterLast('/')
            .replace(Regex("\\.[a-z0-9]{2,4}$", RegexOption.IGNORE_CASE), "")
            .replace('_', ' ')
            .replaceFirst(TRACK_PREFIX, "")
            .replace(Regex("\\.{2,}"), " ")
            .replace(Regex("\\s+"), " ")
            .trim()

    /** Removes a setlist block the Mac app appended to an NFO plot. */
    fun stripSetlist(plot: String?): String? {
        if (plot.isNullOrEmpty()) return plot
        val i = plot.indexOf("\n\n$NFO_SETLIST_HEADING\n")
        val out = (if (i >= 0) plot.substring(0, i) else if (plot.startsWith("$NFO_SETLIST_HEADING\n")) "" else plot).trim()
        return out.ifEmpty { null }
    }
}
