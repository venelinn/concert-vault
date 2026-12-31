package app.concertvault.tv.data.search

import app.concertvault.tv.data.nas.ConcertNas
import kotlinx.serialization.Serializable

/** A song of a concert: file index [f], start [s] and end [e] seconds (null: to the file's end), title [t]. */
@Serializable
data class IndexSong(val f: Int, val s: Double, val e: Double? = null, val t: String)

/** One concert as the TV searches it (spec 007 contracts/viewing-sessions.md `GET /index`). */
@Serializable
data class IndexConcert(
    val id: String,
    val artist: String? = null,
    val title: String? = null,
    val date: String? = null,
    val venue: String? = null,
    val city: String? = null,
    val poster: String? = null,
    val playCount: Int = 0,
    val lastPlayedAt: String? = null,
    val songs: List<IndexSong> = emptyList(),
    /** The large backdrop when it's good enough for the screensaver (spec 008), else null. */
    val ambient: String? = null,
    /** Any backdrop, sharp or not: the screensaver's "Use every background" (older Macs: null). */
    val backdrop: String? = null,
    val logo: String? = null,
    /** Sound filter tags (immersive, 7.1, 5.1, stereo, lossless, hires). */
    val sound: List<String> = emptyList(),
    /** The first file's audio codec as ffprobe names it ("dts", "truehd", "ac3"…). */
    val audioCodec: String? = null,
    /** Picture tier as on the cards: "4K", "HD" (Full HD too) or "SD"; older Macs: null. */
    val quality: String? = null,
    /** A home video (spec 018): not in the screensaver; Play next keeps home videos and concerts apart. */
    val home: Boolean = false,
)

/** The whole index with the Mac's version (ETag), cached on the TV when paired. */
@Serializable
data class CatalogIndexFile(val version: String, val concerts: List<IndexConcert>)

/** The same index from the NAS snapshot (spec 003), so search works with the Mac off. */
fun ConcertNas.toIndex(): IndexConcert = IndexConcert(
    id = id, artist = artist, title = title, date = date, venue = venue, city = city, poster = poster,
    playCount = playCount, lastPlayedAt = lastPlayedAt,
    ambient = backdrop?.takeIf { ambient }, backdrop = backdrop, logo = logo, sound = sound,
    audioCodec = playlist.firstOrNull()?.audioCodec, quality = quality, home = home,
    songs = buildList {
        playlist.forEachIndexed { f, file ->
            if (file.chapters.isNotEmpty()) {
                file.chapters.forEachIndexed { i, c -> add(IndexSong(f, c.start, file.chapters.getOrNull(i + 1)?.start ?: file.durationSeconds, c.title)) }
            } else if (file.title != null) {
                add(IndexSong(f, 0.0, file.durationSeconds, file.title))
            }
        }
    },
)
