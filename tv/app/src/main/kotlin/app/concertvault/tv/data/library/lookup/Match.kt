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
     * The TMDb result for a concert: the title mostly matches (≥ 0.6) and a known artist appears in the title
     * or overview. The year differs by at most 1 (concert films often come out a year after the show),
     * except when the film's own title names the artist: a show filmed in 1981 can come out in 2007 ("Queen
     * Rock Montreal") and the name already ties it to the band. Ties go to the closest year.
     * (The Mac's `match.ts` keeps the strict year; the TV has no Fix screen to correct a miss yet.)
     */
    fun pickMovie(results: List<Movie>, artist: String?, title: String?, year: Int?): Movie? {
        val wanted = listOfNotNull(artist, title).joinToString(" ")
        val a = artist?.let(ParseName::normalizeText)
        var best: Triple<Movie, Double, Int>? = null
        for (m in results) {
            if (m.posterPath == null) continue
            if (a != null && a !in ParseName.normalizeText("${m.title} ${m.overview.orEmpty()}")) continue
            val score = maxOf(titleScore(title ?: wanted, m.title), titleScore(wanted, m.title))
            val y = m.releaseDate?.take(4)?.toIntOrNull()
            val gap = if (year != null && y != null) kotlin.math.abs(y - year) else 0
            val named = a != null && a in ParseName.normalizeText(m.title)
            if (gap > 1 && !named) continue
            if (score < 0.6) continue
            if (best == null || score > best.second || (score == best.second && gap < best.third)) best = Triple(m, score, gap)
        }
        return best?.first
    }

    /**
     * A Wikipedia article for a concert (keyless posters): its title (without the "(… album)" part) mostly
     * matches the show, the artist appears in the title or short description, and the description says it is
     * a live recording, concert, video or film, never a studio album, song or discography.
     */
    fun pickArticle(pages: List<Article>, artist: String?, title: String?): Article? {
        val show = title ?: return null
        val a = artist?.let(ParseName::normalizeText) ?: return null
        var best: Pair<Article, Double>? = null
        for (p in pages) {
            if (p.image == null) continue
            val about = ParseName.normalizeText(p.description.orEmpty())
            if (!LIVE.containsMatchIn(about) || NOT_LIVE.containsMatchIn(about)) continue
            if (a !in ParseName.normalizeText("${p.title} ${p.description.orEmpty()}")) continue
            val name = p.title.replace(Regex("\\s*\\([^)]*\\)\\s*$"), "")
            val score = maxOf(titleScore(show, name), titleScore("$artist $show", name))
            if (score >= 0.6 && (best == null || score > best.second)) best = p to score
        }
        return best?.first
    }

    data class Article(val title: String, val description: String?, val image: String?)

    private val LIVE = Regex("\\b(live|concert|video|film|documentary)\\b")
    private val NOT_LIVE = Regex("\\b(studio album|single|song|discography|compilation)\\b")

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
