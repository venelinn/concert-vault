package app.concertvault.tv.data

import java.text.Normalizer
import kotlinx.serialization.Serializable

/**
 * Song lists (spec 012 phase 2): smart playlists saved from a song search. "Every Comfortably Numb"
 * holds every performance of a song (by song key); "Songs with Richie Sambora" every song whose title
 * credits that guest. The Mac fills them; same rules as src/lib/collections/song-lists.ts.
 */
@Serializable
data class SongList(
    val id: String,
    /** "song" or "guest". */
    val kind: String,
    /** Song key, or the guest's tidied name. */
    val value: String,
    val name: String,
    val createdAt: String? = null,
    val updatedAt: String,
    val deletedAt: String? = null,
)

private val CREDIT_IN_BRACKETS = Regex("""[(\[]\s*(?:feat\.?|ft\.?|featuring|with)\s+([^)\]]+)[)\]]""", RegexOption.IGNORE_CASE)
private val CREDIT_AT_END = Regex("""\s(?:feat\.|ft\.|featuring)\s+([^()\[\]]+)$""", RegexOption.IGNORE_CASE)
private val SPLIT = Regex("""\s*(?:,|&|\band\b|\+)\s*""")

/** Lower case, accents and punctuation gone, one space (the Mac's `tidy`). */
fun tidy(text: String): String =
    Normalizer.normalize(text, Normalizer.Form.NFKD)
        .replace(Regex("\\p{M}+"), "")
        .lowercase()
        .replace(Regex("['’`]"), "")
        .replace(Regex("[^\\p{L}\\p{N}]+"), " ")
        .trim()

/** Guests credited in a song title: "Bed of Roses (feat. Richie Sambora)" → ["Richie Sambora"]. */
fun guestsOf(title: String): List<String> {
    val t = title.trim()
    val parts = CREDIT_IN_BRACKETS.findAll(t).map { it.groupValues[1] }.toMutableList()
    CREDIT_AT_END.find(t)?.let { parts += it.groupValues[1] }
    return parts.flatMap { it.split(SPLIT) }.map { it.trim() }.filter { it.length > 1 && it[0].isUpperCase() }
}

/** A song's name without its guest credits. */
fun songName(title: String): String =
    title.replace(CREDIT_IN_BRACKETS, "").replace(CREDIT_AT_END, "").replace(Regex("\\s+"), " ").trim().ifEmpty { title.trim() }

fun songListId(kind: String, value: String): String = "$kind-${tidy(value).replace(' ', '-')}".take(120)

fun newSongList(kind: String, value: String, name: String): SongList {
    val v = if (kind == "guest") tidy(value) else value
    val now = stampNow()
    return SongList(songListId(kind, v), kind, v, name.trim().take(80), now, now)
}

fun SongList.deleted(): SongList = stampNow().let { copy(updatedAt = it, deletedAt = it) }

/** A collection that is a song list: the owner made it, so it can be deleted. */
val Playlist.isSongList: Boolean get() = auto && (category == "song" || category == "guest")
