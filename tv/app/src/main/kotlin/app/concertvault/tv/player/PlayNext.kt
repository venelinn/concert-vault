package app.concertvault.tv.player

import app.concertvault.tv.data.ConcertSummary
import app.concertvault.tv.data.Song
import app.concertvault.tv.data.search.IndexConcert
import kotlin.random.Random

// Play next (2026-12-23): when a concert ends, the next one starts after a short countdown.

/** Seconds the "Up next" card counts down before the next concert starts. */
const val UP_NEXT_SECONDS = 15

/** The concert that plays next, as the card shows it. */
data class UpNext(
    val id: String,
    val artist: String?,
    val title: String?,
    val meta: String,
    val backdrop: String?,
    val logo: String?,
)

fun ConcertSummary.toUpNext() = UpNext(id, artist, show, metaLine, backdrop ?: poster, logo)

object PlayNext {
    /** A closing-credits chapter in the languages the library has ("Credits", "End credits", "Générique"…). */
    private val CREDITS = Regex(
        """^\s*(?:\d+\s*[.):-]?\s*)?(?:(?:(?:end|closing|final)\s+)?credits\b|g[ée]n[ée]rique\b|abspann\b|titres\s+de\s+fin\b|(?:финални\s+)?надписи\b|titoli\s+di\s+coda\b|cr[ée]ditos\b)|\bend\s+credits\b""",
        RegexOption.IGNORE_CASE,
    )

    fun isCredits(title: String) = CREDITS.containsMatchIn(title)

    /**
     * Seconds into the whole concert where the card appears: the start of a credits chapter in the last
     * quarter, else [UP_NEXT_SECONDS] before the end. Null when the length isn't known.
     */
    fun cueAt(songs: List<Song>, fileStarts: List<Double>, total: Double?): Double? {
        if (total == null || total <= UP_NEXT_SECONDS * 2) return null
        val credits = songs.lastOrNull { isCredits(it.title) }
            ?.let { (fileStarts.getOrNull(it.fileIndex) ?: return@let null) + it.startSeconds }
            ?.takeIf { it >= total * 0.75 && it < total - 1 }
        return credits ?: (total - UP_NEXT_SECONDS)
    }

    /**
     * The next concert after [currentId]: the same artist's next one by date (wrapping round to the
     * earliest) that isn't watched; else one being watched; else one in My list; else any unwatched one.
     * [skip]: played to the end already, or not playable now (unknown = fine).
     */
    fun pick(
        currentId: String,
        artistKey: String?,
        date: String?,
        index: List<IndexConcert>,
        shelves: List<ConcertSummary>,
        skip: (String) -> Boolean,
        random: Random = Random.Default,
    ): String? {
        fun ok(id: String) = id != currentId && !skip(id)
        if (artistKey != null) {
            val same = index.filter { key(it.artist) == artistKey && ok(it.id) }.sortedWith(compareBy(nullsLast()) { it.date })
            // The same date or year (two shows of one tour) counts as later.
            val later = same.filter { date != null && it.date != null && it.date >= date }
            (later + (same - later.toSet())).firstOrNull()?.let { return it.id }
        }
        shelves.firstOrNull { s -> s.progress?.let { !it.watched && it.playedSeconds > 0 } == true && ok(s.id) }?.let { return it.id }
        shelves.firstOrNull { it.inMyList && ok(it.id) }?.let { return it.id }
        return index.filter { ok(it.id) }.randomOrNull(random)?.id
    }

    /** "Various Artists" on a compilation or a festival is not an artist: no "same artist" for those. */
    private val NOT_AN_ARTIST = setOf("various artists", "various", "va", "v.a.", "multiple artists", "unknown artist")

    /** The same artist, however it is spelt ("Sting", "sting "). */
    fun key(artist: String?): String? = artist?.trim()?.lowercase()?.takeIf { it.isNotEmpty() && it !in NOT_AN_ARTIST }
}
