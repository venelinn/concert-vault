package app.concertvault.tv.data.nas

import app.concertvault.tv.data.Chapter
import app.concertvault.tv.data.GenreCount
import app.concertvault.tv.data.SoundCount
import app.concertvault.tv.data.Progress
import app.concertvault.tv.data.Resume
import kotlinx.serialization.Serializable

/** The NAS sync folder's files (spec 003 contracts/nas-snapshot.md), format 1. */
const val SNAPSHOT_FORMAT = 1

@Serializable
data class SnapshotFile(val path: String, val size: Long)

@Serializable
data class Manifest(
    val format: Int,
    val version: String,
    val catalog: String,
    val files: List<SnapshotFile>,
    val merged: Map<String, String> = emptyMap(),
)

@Serializable
data class NasPlayableFile(
    val id: String,
    val durationSeconds: Double? = null,
    val bytes: Long? = null,
    val container: String,
    val videoCodec: String? = null,
    val audioCodec: String? = null,
    val audioChannels: Int? = null,
    val title: String? = null,
    val chapters: List<Chapter> = emptyList(),
    /** "<share>/<path>" on the NAS, or null when the file isn't on the NAS. */
    val location: String? = null,
    val previews: Map<String, String> = emptyMap(),
)

@Serializable
data class ConcertNas(
    val id: String,
    val artist: String? = null,
    val title: String? = null,
    val date: String? = null,
    val venue: String? = null,
    val city: String? = null,
    val mediaType: String,
    val available: Boolean,
    val quality: String? = null,
    /** The main file has subtitles the player can show: a "CC" label beside HD / SD. */
    val subtitles: Boolean = false,
    /** The main file's sound (ffprobe codec name, channels), for the card's "DTS 5.1". */
    val audioCodec: String? = null,
    val audioChannels: Int? = null,
    val durationSeconds: Double? = null,
    val poster: String? = null,
    val backdrop: String? = null,
    val logo: String? = null,
    val color: String? = null,
    val inMyList: Boolean = false,
    /** Flagged for a chapters review when the Mac published (spec 010). */
    val chaptersFlagged: Boolean = false,
    /** Why it was flagged when the Mac published (older snapshots: only [chaptersFlagged]). */
    val flags: List<String> = emptyList(),
    val progress: Progress? = null,
    val plot: String? = null,
    val formatLabel: String = "",
    val playlist: List<NasPlayableFile> = emptyList(),
    /** Extras on the NAS (older snapshots have none). */
    val extras: List<NasPlayableFile> = emptyList(),
    /** The band's members (spec 017); photos are snapshot paths. Older snapshots have none. */
    val members: app.concertvault.tv.data.TvMembers? = null,
    val resume: Resume? = null,
    val addedAt: String = "",
    val sortDate: String? = null,
    val sortArtist: String? = null,
    val artistKey: String? = null,
    val genres: List<String> = emptyList(),
    /** Sound filter tags (Atmos / DTS:X, 7.1, 5.1, stereo, lossless, hi-res). */
    val sound: List<String> = emptyList(),
    /** The Picture filter's tier: "4K", "Full HD", "HD" or "SD" (older snapshots: null). */
    val resolution: String? = null,
    /** A documentary or movie rather than a concert recording (the Type filter). */
    val film: Boolean = false,
    /** A home video (spec 018): kept out of the Concerts tab, the screensaver and Play next. */
    val home: Boolean = false,
    /** The backdrop is good enough for the screensaver (spec 008). */
    val ambient: Boolean = false,
    val searchText: String = "",
    val progressAt: String? = null,
    val listedAt: String? = null,
    /** Viewings across all TVs and the newest one (spec 007). */
    val playCount: Int = 0,
    val lastPlayedAt: String? = null,
    val present: Boolean = false,
)

@Serializable
data class NasShelf(val id: String, val title: String, val ids: List<String>)

@Serializable
data class NasCatalog(
    val featuredId: String? = null,
    /** The hero's concerts of the day (spec 009); older snapshots have only [featuredId]. */
    val featuredIds: List<String> = emptyList(),
    val genres: List<GenreCount> = emptyList(),
    val sounds: List<SoundCount> = emptyList(),
    val shelves: List<NasShelf> = emptyList(),
    val concerts: List<ConcertNas> = emptyList(),
    /** Playlists (spec 011), deleted ones as tombstones; older snapshots have none. */
    val playlists: List<app.concertvault.tv.data.Playlist> = emptyList(),
    /** The stats screen by period ("7", "30", "180"), as of the Mac's last publish. */
    val stats: Map<String, app.concertvault.tv.data.TvStats> = emptyMap(),
    /** The TV's own library only (spec 005): each band's background by artist key, for the stats screen. */
    val bandBackdrops: Map<String, String> = emptyMap(),
)
