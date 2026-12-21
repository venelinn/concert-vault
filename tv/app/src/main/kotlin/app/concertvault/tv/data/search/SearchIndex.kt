package app.concertvault.tv.data.search

import kotlin.math.abs
import kotlin.math.ln
import kotlin.math.min

/** Where a song is played: concert, file index, start and end seconds. */
data class SongHit(val concertId: String, val fileIndex: Int, val start: Double, val end: Double?, val title: String)

enum class SuggestionKind(val weight: Double, val cap: Int) {
    Artist(2.0, 3), Concert(1.2, 3), Song(1.0, 5), Venue(0.8, 2), City(0.8, 2), Year(1.0, 2),
    /** A guest credited in song titles ("feat. Richie Sambora", spec 012 phase 2): leads to those songs. */
    Guest(1.6, 2),
    ;

    /** Leads to songs (performances) rather than whole concerts. */
    val songs: Boolean get() = this == Song || this == Guest
}

/** One suggestion: a thing in the library and the concerts it leads to (for a song: where it's played). */
data class Suggestion(
    val kind: SuggestionKind,
    val label: String,
    /** Normalised identity (artist name, song key, place, year). */
    val key: String,
    val concertIds: List<String>,
    val hits: List<SongHit> = emptyList(),
)

/**
 * Search on the TV (spec 007 research R5), built once per catalog so it's instant and works with the Mac
 * off. Two answers per query:
 * - [suggest]: artists, concerts, songs, places and years whose name matches every typed word;
 * - [searchConcerts]: the concerts themselves, matched across all their fields and songs.
 * A typed word matches a word of the library exactly, as a prefix (the word being typed) or with a small
 * typo (one for 4–7 letters, two from 8). Numbers match only exactly or as a prefix. A word that matches
 * nothing at all ("pnk floyd") is ignored when the other words match.
 */
class SearchIndex(concerts: List<IndexConcert>) {
    private class Entry(val suggestion: Suggestion, val tokens: List<String>)

    private val entries: List<Entry>
    /** Word → suggestion entries containing it. */
    private val postings = HashMap<String, MutableList<Int>>()
    /** Word → concerts containing it, with how much the field counts (artist 3 … song 1). */
    private val concertPostings = HashMap<String, HashMap<Int, Double>>()
    /** Word → concerts with it in their own fields (artist, title, place, year), songs left out. */
    private val fieldPostings = HashMap<String, MutableSet<Int>>()
    /** Every known word by length, for typo matching. */
    private val byLength = HashMap<Int, MutableList<String>>()
    private val list: List<IndexConcert> = concerts

    val concerts: Map<String, IndexConcert> = concerts.associateBy { it.id }

    init {
        class Acc(val kind: SuggestionKind, val key: String) {
            val labels = HashMap<String, Int>()
            val ids = LinkedHashSet<String>()
            val hits = mutableListOf<SongHit>()
        }
        val acc = LinkedHashMap<String, Acc>()
        fun add(kind: SuggestionKind, key: String?, label: String?, concertId: String, hit: SongHit? = null) {
            if (key.isNullOrBlank() || label.isNullOrBlank()) return
            val a = acc.getOrPut("${kind.name}:$key") { Acc(kind, key) }
            a.labels[label.trim()] = (a.labels[label.trim()] ?: 0) + 1
            a.ids += concertId
            hit?.let { a.hits += it }
        }
        fun index(i: Int, text: String?, weight: Double, song: Boolean = false) {
            for (t in tokens(text)) {
                val m = concertPostings.getOrPut(t) { HashMap() }
                if ((m[i] ?: 0.0) < weight) m[i] = weight
                if (!song) fieldPostings.getOrPut(t) { HashSet() }.add(i)
            }
        }
        val artists = concerts.mapNotNull { normalize(it.artist).ifEmpty { null } }.toSet()
        concerts.forEachIndexed { i, c ->
            val artist = normalize(c.artist)
            val title = normalize(c.title)
            val venue = c.venue?.takeIf { isPlace(normalize(it), artist, title) }
            val year = c.date?.take(4)?.takeIf { it.length == 4 && it.all(Char::isDigit) }
            add(SuggestionKind.Artist, artist.ifEmpty { null }, c.artist, c.id)
            if (title.isNotEmpty() && title != artist) add(SuggestionKind.Concert, title, c.title, c.id)
            add(SuggestionKind.Venue, normalize(venue).ifEmpty { null }, venue, c.id)
            add(SuggestionKind.City, normalize(c.city).ifEmpty { null }, c.city, c.id)
            year?.let { add(SuggestionKind.Year, it, it, c.id) }
            index(i, c.artist, 3.0)
            index(i, c.title, 2.0)
            index(i, venue, 1.5)
            index(i, c.city, 1.5)
            index(i, year, 1.5)
            for (s in c.songs) {
                val name = songName(s.t, artists)
                add(SuggestionKind.Song, SongKey.of(name), name, c.id, SongHit(c.id, s.f, s.s, s.e, name))
                for (g in app.concertvault.tv.data.guestsOf(s.t)) add(SuggestionKind.Guest, app.concertvault.tv.data.tidy(g), g, c.id, SongHit(c.id, s.f, s.s, s.e, name))
                if (SongKey.of(name) != null) index(i, name, 1.0, song = true)
            }
        }
        entries = acc.values.map { a ->
            val label = a.labels.maxByOrNull { it.value }!!.key
            Entry(Suggestion(a.kind, label, a.key, a.ids.toList(), a.hits.toList()), tokens(label))
        }
        entries.forEachIndexed { i, e ->
            for (t in e.tokens.toSet()) postings.getOrPut(t) { mutableListOf() }.add(i)
        }
        for (t in postings.keys + concertPostings.keys) byLength.getOrPut(t.length) { mutableListOf() }.add(t)
    }

    /** Up to [limit] suggestions for what's typed so far; nothing for fewer than 2 characters. */
    fun suggest(query: String, limit: Int = 12): List<Suggestion> {
        val scores = combine(tokens(query)) { token -> postings[token].orEmpty().associateWith { 1.0 } } ?: return emptyList()
        val perKind = HashMap<SuggestionKind, Int>()
        return scores.entries
            .map { (i, q) -> entries[i].suggestion to q + entries[i].suggestion.kind.weight + 0.3 * ln(1.0 + entries[i].suggestion.concertIds.size) }
            .sortedWith(compareByDescending<Pair<Suggestion, Double>> { it.second }.thenBy { it.first.label })
            .map { it.first }
            // A few of each kind, so one artist's songs don't push everything else out.
            .filter { s -> (perKind.merge(s.kind, 1, Int::plus) ?: 0) <= s.kind.cap }
            .take(limit)
            // Grouped by kind for display, best group first (the order of first appearance).
            .let { ranked -> ranked.groupBy { it.kind }.values.flatten() }
    }

    /** The concerts matching [query] across artist, title, place, year and songs, best first. */
    fun searchConcerts(query: String): List<String> {
        val scores = combine(tokens(query)) { token -> concertPostings[token].orEmpty() } ?: return emptyList()
        return scores.entries
            .sortedWith(
                compareByDescending<Map.Entry<Int, Double>> { it.value }
                    .thenByDescending { list[it.key].playCount }
                    .thenBy { list[it.key].artist.orEmpty().lowercase() }
                    .thenBy { list[it.key].date.orEmpty() },
            )
            .map { list[it.key].id }
    }

    /**
     * For concerts found through one of their songs: where that song is played, by concert id, so choosing
     * the concert plays the song. A concert whose own artist, title, place or year already matches every
     * typed word ("paris" for a concert in Paris) isn't in it, even with a song of that name.
     */
    fun songHits(query: String): Map<String, SongHit> {
        val words = tokens(query)
        val songs = combine(words) { token ->
            postings[token].orEmpty().filter { entries[it].suggestion.kind == SuggestionKind.Song }.associateWith { 1.0 }
        } ?: return emptyMap()
        // Concerts whose own fields match every typed word.
        var byFields: Set<Int>? = null
        words.forEachIndexed { i, w ->
            val here = matches(w, last = i == words.lastIndex).keys.flatMapTo(HashSet()) { fieldPostings[it].orEmpty() }
            byFields = byFields?.intersect(here) ?: here
        }
        val explained = byFields.orEmpty().mapTo(HashSet()) { list[it].id }
        val out = LinkedHashMap<String, SongHit>()
        for ((e, _) in songs.entries.sortedByDescending { it.value }) {
            for (hit in entries[e].suggestion.hits) {
                if (hit.concertId !in out && hit.concertId !in explained) out[hit.concertId] = hit
            }
        }
        return out
    }

    /**
     * Items matching every typed word (words that match nothing are skipped), with the summed score:
     * match quality times what [lookup] gives for the item. Null when nothing matches.
     */
    private fun combine(words: List<String>, lookup: (String) -> Map<Int, Double>): Map<Int, Double>? {
        if (words.isEmpty() || words.sumOf { it.length } < 2) return null
        var scores: HashMap<Int, Double>? = null
        var skipped = 0
        words.forEachIndexed { i, w ->
            val here = HashMap<Int, Double>()
            for ((token, quality) in matches(w, last = i == words.lastIndex)) {
                for ((item, weight) in lookup(token)) {
                    val v = quality * weight
                    if ((here[item] ?: 0.0) < v) here[item] = v
                }
            }
            if (here.isEmpty()) {
                skipped++
                return@forEachIndexed
            }
            scores = scores?.let { prev ->
                HashMap<Int, Double>().also { both -> for ((e, q) in here) prev[e]?.let { both[e] = it + q } }
            } ?: here
            if (scores!!.isEmpty()) return null
        }
        if (skipped == words.size) return null
        return scores
    }

    /** Words of the index matching typed word [w], with a quality: exact 3, prefix 2, typo 1. */
    private fun matches(w: String, last: Boolean): Map<String, Double> {
        val out = HashMap<String, Double>()
        val exact = postings.containsKey(w) || concertPostings.containsKey(w)
        if (exact) out[w] = 3.0
        // A real word ("floyd") isn't also read as a typo of another ("flood"); numbers never are.
        val edits = if (exact || w.all(Char::isDigit)) 0 else maxEdits(w.length)
        val minLen = if (last) w.length else w.length - edits
        for ((len, words) in byLength) {
            if (len < minLen) continue
            if (!last && len > w.length + edits) continue
            for (t in words) {
                if (t == w) continue
                when {
                    last && t.startsWith(w) -> out[t] = maxOf(out[t] ?: 0.0, 2.0)
                    // Typos keep the first letter ("pink" isn't "link").
                    edits == 0 || t[0] != w[0] -> Unit
                    abs(len - w.length) <= edits && distance(w, t, edits) <= edits -> out[t] = maxOf(out[t] ?: 0.0, 1.0)
                    // Still typing: compare with the word's beginning.
                    last && len > w.length && distance(w, t.substring(0, w.length), edits) <= edits -> out[t] = maxOf(out[t] ?: 0.0, 0.8)
                }
            }
        }
        return out
    }

    companion object {
        private val NON_WORD = Regex("[^\\p{L}\\p{N}]+")
        private val QUOTES = Regex("['’\"“”`]")
        private val TRACK_NUMBER = Regex("^\\d{1,3}\\s*[.)]\\s+")
        private val QUOTED = Regex("^[\"“](.+?)[\"”]")
        private val BAND_TAG = Regex("\\s*\\[[^\\]]*\\]$")
        private val DASH = Regex("\\s+[-–—]\\s+")

        fun normalize(text: String?): String =
            if (text.isNullOrBlank()) "" else NON_WORD.replace(QUOTES.replace(SongKey.fold(text).replace("&", " and "), ""), " ").trim()

        fun tokens(text: String?): List<String> = normalize(text).split(' ').filter { it.isNotEmpty() }

        /**
         * A chapter title as a song name: without a track number ("02. Money"), an artist of the library in
         * front ("Metallica - One") or the quotes and band of a festival list ("\"Battery\" [Metallica]").
         */
        fun songName(title: String, artists: Set<String>): String {
            var t = title.trim().replace(TRACK_NUMBER, "")
            if (QUOTED.containsMatchIn(t)) t = QUOTED.replace(t.replace(BAND_TAG, ""), "$1").trim()
            val parts = t.split(DASH, limit = 2)
            if (parts.size == 2 && normalize(parts[0]) in artists && parts[1].isNotBlank()) t = parts[1].trim()
            return t.ifEmpty { title.trim() }
        }

        /** A venue that's really a place, not the concert's title or "Artist: Title" copied into it. */
        fun isPlace(venue: String, artist: String, title: String): Boolean =
            venue.isNotEmpty() && venue != title && (title.isEmpty() || !venue.contains(title)) &&
                (artist.isEmpty() || !venue.startsWith(artist))

        /** Typos allowed in a word of [len] letters: none up to 3, one up to 7, then two. */
        fun maxEdits(len: Int): Int = when {
            len <= 3 -> 0
            len <= 7 -> 1
            else -> 2
        }

        /** Optimal string alignment distance, stopping early once it exceeds [max]. */
        fun distance(a: String, b: String, max: Int): Int {
            if (abs(a.length - b.length) > max) return max + 1
            val rows = Array(3) { IntArray(b.length + 1) }
            for (j in 0..b.length) rows[1][j] = j
            for (i in 1..a.length) {
                val prev2 = rows[0]
                val prev = rows[1]
                val cur = rows[2]
                cur[0] = i
                var best = cur[0]
                for (j in 1..b.length) {
                    val cost = if (a[i - 1] == b[j - 1]) 0 else 1
                    var v = min(min(prev[j] + 1, cur[j - 1] + 1), prev[j - 1] + cost)
                    if (i > 1 && j > 1 && a[i - 1] == b[j - 2] && a[i - 2] == b[j - 1]) v = min(v, prev2[j - 2] + 1)
                    cur[j] = v
                    if (v < best) best = v
                }
                if (best > max) return max + 1
                rows[0] = prev
                rows[1] = cur
                rows[2] = prev2
            }
            return rows[1][b.length]
        }
    }
}
