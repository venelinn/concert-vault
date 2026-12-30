package app.concertvault.tv.data.library.lookup

import app.concertvault.tv.data.library.scan.ParseName

/** Port of `src/lib/online/match.ts` (spec 005 research S6): how online results are accepted. */
object Match {
    private val STOP = Regex("\\b(live|at|the|in|from|concert|official|blu-?ray|dvd|deluxe|edition|remastered|\\d{4})\\b")

    private fun words(value: String): List<String> =
        ParseName.normalizeText(value).replace(Regex("[^\\p{L}\\p{N}\\s]"), " ").replace(STOP, " ").split(Regex("\\s+")).filter { it.length > 1 }

    /** 0..1 similarity between a local title and a candidate title (word overlap, order-free). */
    fun titleScore(local: String, candidate: String): Double {
        val a = words(local).toSet()
        val b = words(candidate).toSet()
        if (a.isEmpty() || b.isEmpty()) return 0.0
        val common = a.count { it in b }
        return common.toDouble() / maxOf(a.size, minOf(b.size, a.size + 2))
    }

    data class Movie(val id: Long, val title: String, val releaseDate: String?, val posterPath: String?, val backdropPath: String?, val overview: String?)

    /**
     * The TMDb result for a concert: the title mostly matches (≥ 0.6), the year differs by at most 1 (concert
     * films often come out a year after the show), and a known artist appears in the title or overview.
     */
    fun pickMovie(results: List<Movie>, artist: String?, title: String?, year: Int?): Movie? {
        val wanted = listOfNotNull(artist, title).joinToString(" ")
        val a = artist?.let(ParseName::normalizeText)
        var best: Pair<Movie, Double>? = null
        for (m in results) {
            if (m.posterPath == null) continue
            if (a != null && a !in ParseName.normalizeText("${m.title} ${m.overview.orEmpty()}")) continue
            val score = maxOf(titleScore(title ?: wanted, m.title), titleScore(wanted, m.title))
            val y = m.releaseDate?.take(4)?.toIntOrNull()
            if (year != null && y != null && kotlin.math.abs(y - year) > 1) continue
            if (score >= 0.6 && (best == null || score > best.second)) best = m to score
        }
        return best?.first
    }

    /** `src/lib/various.ts` bandNameVariants: "Heaven and Hell" ↔ "Heaven & Hell", "ft." → "featuring". */
    fun bandNameVariants(name: String): List<String> {
        val base = name.replace(Regex("\\s+"), " ").trim()
        if (base.isEmpty()) return emptyList()
        val out = mutableListOf(base)
        fun add(v: String) {
            val s = v.replace(Regex("\\s+"), " ").trim()
            if (s.isNotEmpty() && out.none { it.equals(s, ignoreCase = true) }) out += s
        }
        add(base.replace(Regex("\\s+and\\s+", RegexOption.IGNORE_CASE), " & "))
        add(base.replace(Regex("\\s*&\\s*"), " and "))
        add(base.replace(Regex("\\b(?:ft|feat)\\.?(?=\\s)", RegexOption.IGNORE_CASE), "featuring").replace(Regex("\\s*&\\s*"), " and "))
        return out
    }
}
