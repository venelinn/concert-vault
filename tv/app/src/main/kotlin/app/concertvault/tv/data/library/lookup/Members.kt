package app.concertvault.tv.data.library.lookup

import java.net.URLDecoder
import java.net.URLEncoder
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull

/**
 * Band members on a standalone TV: a port of the Mac's `src/lib/members/parse.ts` and `lineup.ts` (spec 017
 * research M1–M7). MusicBrainz says who was in the band and when, Wikidata which portrait (P18) each member
 * has on Commons. Pure: the requests are in [Lookups].
 */
object Members {
    /** One stretch in the band; dates "YYYY", "YYYY-MM" or "YYYY-MM-DD", either may be missing. */
    @Serializable
    data class Span(val begin: String? = null, val end: String? = null, val ended: Boolean = false)

    data class Member(val mbid: String, val name: String, val roles: List<String>, val founder: Boolean, val spans: List<Span>)

    /** Most members a row shows (FR-010). */
    const val ROW_LIMIT = 12

    private val ROLE_LABEL = mapOf(
        "membranophone" to "drums",
        "guitar family" to "guitar",
        "drums (drum set)" to "drums",
        "drum set" to "drums",
        "vocal" to "vocals",
        "other vocals" to "vocals",
        "electric bass guitar" to "bass guitar",
        "bass" to "bass guitar",
    )

    private fun JsonObject.str(k: String) = (this[k] as? JsonPrimitive)?.contentOrNull

    /**
     * `artist/<mbid>?inc=artist-rels`: "member of band" relations pointing at the band (direction backward),
     * people only; a person's several stretches become one member. Null for a solo artist (a Person).
     */
    fun parse(artist: JsonObject): List<Member>? {
        if (artist.str("type") == "Person") return null
        val byId = linkedMapOf<String, Member>()
        for (r in (artist["relations"] as? JsonArray).orEmpty().mapNotNull { it as? JsonObject }) {
            if (r.str("type") != "member of band" || r.str("direction") != "backward") continue
            val a = r["artist"] as? JsonObject ?: continue
            val id = a.str("id") ?: continue
            val type = a.str("type")
            if (type != null && type != "Person") continue
            val old = byId[id] ?: Member(id, a.str("name").orEmpty(), emptyList(), false, emptyList())
            var founder = old.founder
            val roles = old.roles.toMutableList()
            for (attr in (r["attributes"] as? JsonArray).orEmpty().mapNotNull { (it as? JsonPrimitive)?.contentOrNull }) {
                if (attr == "original") founder = true
                else (ROLE_LABEL[attr] ?: attr).let { if (it !in roles) roles += it }
            }
            val begin = r.str("begin")?.ifBlank { null }
            val end = r.str("end")?.ifBlank { null }
            val ended = (r["ended"] as? JsonPrimitive)?.booleanOrNull == true || end != null
            byId[id] = old.copy(founder = founder, roles = roles, spans = old.spans + Span(begin, end, ended))
        }
        return byId.values.map { m -> m.copy(spans = m.spans.sortedBy { it.begin.orEmpty() }) }
    }

    /** The Wikidata query mapping MusicBrainz ids to items and their image. Ids are checked UUIDs. */
    fun portraitsQuery(mbids: List<String>): String {
        val ids = mbids.filter { Regex("^[0-9a-f-]{36}$").matches(it) }.joinToString(" ") { "\"$it\"" }
        return "SELECT ?mb ?item ?img WHERE { VALUES ?mb { $ids } ?item wdt:P434 ?mb . OPTIONAL { ?item wdt:P18 ?img } }"
    }

    /** Wikidata's answer: MBID → the Commons file name of the member's portrait (P18). */
    fun parsePortraits(data: JsonObject): Map<String, String> {
        val out = mutableMapOf<String, String>()
        val bindings = ((data["results"] as? JsonObject)?.get("bindings") as? JsonArray).orEmpty().mapNotNull { it as? JsonObject }
        for (b in bindings) {
            val mbid = (b["mb"] as? JsonObject)?.str("value") ?: continue
            val img = (b["img"] as? JsonObject)?.str("value") ?: continue
            val file = runCatching { URLDecoder.decode(img.substringAfter("/Special:FilePath/", ""), "UTF-8") }.getOrNull()?.ifBlank { null } ?: continue
            out.putIfAbsent(mbid, file)
        }
        return out
    }

    /** A 500 px Commons thumbnail of a file. */
    fun commonsThumbUrl(file: String): String =
        "https://commons.wikimedia.org/wiki/Special:FilePath/${URLEncoder.encode(file, "UTF-8").replace("+", "%20")}?width=500"

    // ---- Who was in the band on a concert's date (lineup.ts)

    private val DATE = Regex("^(\\d{4})(?:-(\\d{2}))?(?:-(\\d{2}))?")

    /** A date at its own precision as the days it covers: "1995" → 1995-01-01…1995-12-31. */
    private fun range(date: String?): Pair<String, String>? {
        val m = date?.let { DATE.find(it) } ?: return null
        val (y, mo, d) = m.destructured
        return when {
            d.isNotEmpty() -> "$y-$mo-$d" to "$y-$mo-$d"
            mo.isNotEmpty() -> "$y-$mo-01" to "$y-$mo-31"
            else -> "$y-01-01" to "$y-12-31"
        }
    }

    private fun inSpan(span: Span, concert: Pair<String, String>): Boolean {
        val begin = range(span.begin)
        if (begin != null && begin.first > concert.second) return false
        if (span.end == null) return !span.ended
        val end = range(span.end)
        return end == null || end.second >= concert.first
    }

    fun isCurrent(m: Member) = m.spans.any { it.end == null && !it.ended }

    private fun firstBegin(m: Member) = m.spans.mapNotNull { range(it.begin)?.first }.minOrNull() ?: "9999"

    /** Founders first, then by when they joined, then by name. */
    fun sort(members: List<Member>): List<Member> =
        members.sortedWith(compareByDescending<Member> { it.founder }.thenBy { firstBegin(it) }.thenBy { it.name })

    /** Kind "lineup" (in the band on the concert's date) or "current"; null when that leaves nobody. */
    data class Lineup(val kind: String, val members: List<Member>)

    fun lineupFor(members: List<Member>, concertDate: String?): Lineup? {
        val date = range(concertDate)
        val dated = members.any { m -> m.spans.any { it.begin != null } }
        val picked = if (date != null && dated) members.filter { m -> m.spans.any { inSpan(it, date) } } else members.filter(::isCurrent)
        if (picked.isEmpty()) return null
        return Lineup(if (date != null && dated) "lineup" else "current", sort(picked))
    }

    /** "Dave Gahan" → "DG", "Martin L. Gore" → "MG", "Slash" → "S". */
    fun initialsOf(name: String): String {
        val words = name.split(Regex("\\s+")).filter { w -> w.any { it.isLetter() } }
        val pick = if (words.size > 1) listOf(words.first(), words.last()) else words
        return pick.joinToString("") { w -> w.dropWhile { !it.isLetter() }.take(1).uppercase() }
    }

    /** A stable tone 1–6 for a name (the initials circle's tint), as the Mac's `toneOf`. */
    fun toneOf(name: String): Int {
        var h = 0
        var i = 0
        while (i < name.length) {
            val cp = name.codePointAt(i)
            h = 31 * h + cp
            i += Character.charCount(cp)
        }
        return ((h.toLong() and 0xffffffffL) % 6).toInt() + 1
    }
}
