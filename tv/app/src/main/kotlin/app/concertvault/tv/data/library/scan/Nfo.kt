package app.concertvault.tv.data.library.scan

// Port of src/lib/scan/nfo.ts (spec 005 research S2): Kodi/Jellyfin <movie> / <musicvideo> sidecars.
// Scene-release NFOs (ASCII art) are ignored. Episodes (spec 013) aren't scanned on the TV.

data class NfoInfo(
    val title: String?,
    val artist: String?,
    val date: String?,
    val plot: String?,
    val genre: String?,
    val tmdbId: String?,
    /** `<streamdetails><video><width>`: the TV's resolution source (research S5). */
    val width: Int? = null,
)

object Nfo {
    private val ENTITIES = mapOf("amp" to "&", "lt" to "<", "gt" to ">", "quot" to "\"", "apos" to "'")
    private val ROOT = Regex("<(movie|musicvideo)(?:\\s[^>]*)?>([\\s\\S]*?)</\\1>", RegexOption.IGNORE_CASE)
    private val TMDB = Regex("<uniqueid[^>]*type=[\"']tmdb[\"'][^>]*>\\s*(\\d+)\\s*</uniqueid>", RegexOption.IGNORE_CASE)

    private fun decode(value: String): String =
        value.replace(Regex("<!\\[CDATA\\[([\\s\\S]*?)]]>"), "$1")
            .replace(Regex("&(#x[0-9a-fA-F]+|#\\d+|\\w+);")) { m ->
                val e = m.groupValues[1]
                when {
                    e.startsWith("#x", ignoreCase = true) -> String(Character.toChars(e.substring(2).toInt(16)))
                    e.startsWith("#") -> String(Character.toChars(e.substring(1).toInt()))
                    else -> ENTITIES[e] ?: m.value
                }
            }
            .trim()

    private fun field(xml: String, tag: String): String? {
        val m = Regex("<$tag(?:\\s[^>]*)?>([\\s\\S]*?)</$tag>", RegexOption.IGNORE_CASE).find(xml)
        val v = m?.let { decode(it.groupValues[1]) } ?: ""
        return v.ifEmpty { null }
    }

    private fun dateFrom(premiered: String?, year: String?): String? {
        Regex("^(\\d{4})-(\\d{2})-(\\d{2})").find(premiered ?: "")?.let {
            return ConcertDates.make(it.groupValues[1].toInt(), it.groupValues[2].toInt(), it.groupValues[3].toInt())
        }
        return Regex("^(\\d{4})").find(year ?: "")?.let { ConcertDates.make(it.groupValues[1].toInt()) }
    }

    fun parse(text: String): NfoInfo? {
        val root = ROOT.find(text) ?: return null
        val xml = root.groupValues[2]
        return NfoInfo(
            title = field(xml, "title"),
            artist = field(xml, "artist"),
            date = dateFrom(field(xml, "premiered") ?: field(xml, "aired"), field(xml, "year")),
            plot = Setlist.stripSetlist(field(xml, "plot") ?: field(xml, "outline")),
            genre = field(xml, "genre"),
            tmdbId = TMDB.find(xml)?.groupValues?.get(1) ?: field(xml, "tmdbid"),
            width = field(xml, "streamdetails")?.let { field(it, "width") }?.toIntOrNull()
                ?: Regex("<streamdetails[\\s\\S]*?<width>\\s*(\\d+)\\s*</width>", RegexOption.IGNORE_CASE).find(xml)?.groupValues?.get(1)?.toIntOrNull(),
        )
    }
}
