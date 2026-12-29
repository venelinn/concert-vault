package app.concertvault.tv.data

import app.concertvault.tv.data.search.SongKey
import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import kotlinx.serialization.Serializable
import kotlin.math.abs

/**
 * Playlists (spec 011, contracts/tv-api.md "Playlists"): named lists of whole concerts and single songs.
 * The TV always sends a whole playlist (newest wins on the Mac); a deletion is the playlist with
 * [Playlist.deletedAt] set.
 */
@Serializable
data class PlaylistItem(
    val concertId: String,
    val fileId: String? = null,
    val songKey: String? = null,
    val title: String? = null,
    val start: Double? = null,
    val seconds: Double? = null,
    val addedAt: String? = null,
    /** A TV show's episode (spec 013): its season, number and own name ("Madonna"). */
    val season: Int? = null,
    val episode: Int? = null,
    val episodeName: String? = null,
    val episodePlot: String? = null,
) {
    val isSong: Boolean get() = songKey != null || title != null || start != null

    /** Same concert, or same song in the same file (FR-003), as on the Mac. */
    val key: String
        get() = if (!isSong) "c:$concertId" else "s:$concertId:${fileId.orEmpty()}:${songKey ?: start?.let { Math.round(it).toString() } ?: title.orEmpty()}"
}

@Serializable
data class Playlist(
    val id: String,
    val name: String = "",
    val description: String? = null,
    val createdAt: String? = null,
    val updatedAt: String,
    val deletedAt: String? = null,
    val items: List<PlaylistItem> = emptyList(),
    /** A collection built from data on the Mac (spec 012): read-only on the TV. */
    val auto: Boolean = false,
    /** For collections: "documentary", "folder", "series", "festival", "venue" or "decade"; "show" for a TV show (spec 013). */
    val category: String? = null,
    /** A show's own cover and backdrop, when the owner picked them on the Mac (spec 013 "Show images"). */
    val cover: String? = null,
    val backdrop: String? = null,
) {
    /** A TV show (spec 013): its episodes in order, shown under Documentaries. */
    val isShow: Boolean get() = category == "show"

    /** A folder of home videos (spec 018), shown beside My list. */
    val isHomeVideos: Boolean get() = category == "home"
}

@Serializable
data class PlaylistsResponse(val playlists: List<Playlist> = emptyList())

/** Now, in the Mac's time format ("2026-12-01T17:26:46.521Z"), so times compare as strings. */
fun stampNow(): String = STAMP.format(Instant.now())
private val STAMP: DateTimeFormatter = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'").withZone(ZoneOffset.UTC)

/** How far before a song's chapter playback starts, so its first note isn't cut (spec 011 FR-005). */
const val SONG_LEAD_IN = 1.5

fun newPlaylist(name: String, first: PlaylistItem?): Playlist {
    val now = stampNow()
    return Playlist(java.util.UUID.randomUUID().toString(), name.trim().replace(Regex("\\s+"), " ").take(80), null, now, now, null, listOfNotNull(first?.copy(addedAt = now)))
}

/** With [item] added at the end (no-op when it's already there). */
fun Playlist.with(item: PlaylistItem): Playlist =
    if (items.any { it.key == item.key }) this else copy(items = items + item.copy(addedAt = stampNow()), updatedAt = stampNow())

fun Playlist.without(item: PlaylistItem): Playlist = copy(items = items.filterNot { it.key == item.key }, updatedAt = stampNow())

fun Playlist.moved(from: Int, to: Int): Playlist {
    if (from !in items.indices || to !in items.indices || from == to) return this
    val list = items.toMutableList()
    list.add(to, list.removeAt(from))
    return copy(items = list, updatedAt = stampNow())
}

fun Playlist.deleted(): Playlist = stampNow().let { copy(items = emptyList(), updatedAt = it, deletedAt = it) }

/** A song entry for a song in a concert's setlist. */
fun songItem(concertId: String, files: List<PlayableFile>, song: Song, length: Double?): PlaylistItem =
    PlaylistItem(concertId, files.getOrNull(song.fileIndex)?.id, SongKey.of(song.title), song.title, song.startSeconds, length)

/** Where a playlist entry plays in its concert: a file range, or one song clipped from its file. */
data class Clip(val fileIndex: Int, val start: Double, val end: Double?)

/**
 * Finds what an entry plays in [detail] now (FR-002): the whole concert, or the song by key in the same
 * file, then anywhere, then by its saved start (±3 s). Null when the song is gone. Songs start
 * [SONG_LEAD_IN] early and end at the next chapter (or the file's end).
 */
fun PlaylistItem.clips(detail: ConcertDetail): List<Clip>? {
    val files = detail.playlist
    if (!isSong) return files.indices.map { Clip(it, 0.0, null) }
    data class Cand(val file: Int, val start: Double, val end: Double?, val key: String?)
    val cands = buildList {
        files.forEachIndexed { i, f ->
            when {
                f.chapters.isNotEmpty() -> f.chapters.forEachIndexed { c, ch ->
                    add(Cand(i, ch.start, f.chapters.getOrNull(c + 1)?.start ?: f.durationSeconds, SongKey.of(ch.title)))
                }
                f.title != null -> add(Cand(i, 0.0, null, SongKey.of(f.title)))
            }
        }
    }
    val sameFile = files.indexOfFirst { it.id == fileId }
    fun near(c: Cand) = abs(c.start - (start ?: c.start))
    val found = songKey?.let { k ->
        cands.filter { it.key == k && it.file == sameFile }.minByOrNull(::near) ?: cands.filter { it.key == k }.minByOrNull(::near)
    } ?: start?.let { cands.filter { c -> c.file == sameFile && near(c) <= 3 }.minByOrNull(::near) }
    return found?.let { listOf(Clip(it.file, (it.start - SONG_LEAD_IN).coerceAtLeast(0.0), it.end)) }
}
