package app.concertvault.tv.data

import kotlinx.serialization.Serializable

// Shapes from specs/002-google-tv-app/contracts/tv-api.md. Unknown fields are ignored (additive
// changes don't need a new API version).

const val API_VERSION = 1

@Serializable
data class Info(val app: String, val api: Int)

@Serializable
data class PairRequest(val code: String, val deviceName: String)

@Serializable
data class PairResponse(val deviceId: String, val token: String)

@Serializable
data class Progress(val playedSeconds: Double, val durationSeconds: Double? = null, val watched: Boolean)

@Serializable
data class PlayableFile(
    val id: String,
    val url: String,
    val durationSeconds: Double? = null,
    /** The file's size in bytes (older Macs and snapshots: none). */
    val bytes: Long? = null,
    val container: String,
    val videoCodec: String? = null,
    val audioCodec: String? = null,
    val audioChannels: Int? = null,
    /** The song, when the concert is one file per song. */
    val title: String? = null,
    /** Songs inside the file, by start time in seconds. */
    val chapters: List<Chapter> = emptyList(),
)

@Serializable
data class Chapter(val start: Double, val title: String)

@Serializable
data class Resume(val fileId: String, val positionSeconds: Double)

/** PUT /progress/:concertId body (contracts/tv-api.md). */
@Serializable
data class ProgressReport(val fileId: String?, val positionSeconds: Double, val playedSeconds: Double, val durationSeconds: Double?)

/** PUT /review/:concertId body (spec 010): where playback was when the chapters were flagged. */
@Serializable
data class ReviewMark(
    val positionSeconds: Double? = null,
    val song: String? = null,
    /** Why ([FlagReason.key]); the Mac takes none as "chapters". */
    val reason: String? = null,
    /** What the player saw: sound format and output, decoder, last error. */
    val detail: String? = null,
)

/** Why a concert is flagged on the TV (spec 010, 2026-12-24); the Mac lists it with the reason. */
enum class FlagReason(val key: String) {
    Chapters("chapters"), Playback("playback"), Sound("sound"), Picture("picture"), Subtitles("subtitles"), Info("info");

    companion object {
        fun of(key: String) = entries.firstOrNull { it.key == key }
        /** Known keys only, in menu order. */
        fun ordered(keys: Collection<String>): List<String> = entries.map { it.key }.filter { it in keys }
    }
}

@Serializable
data class ConcertDetail(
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
    val progress: Progress? = null,
    val plot: String? = null,
    val formatLabel: String = "",
    val playlist: List<PlayableFile> = emptyList(),
    val resume: Resume? = null,
    /** Flagged for a chapters review (spec 010); the owner fixes it on the Mac. */
    val chaptersFlagged: Boolean = false,
    /** Why it is flagged ([FlagReason] keys); an older Mac sends only [chaptersFlagged]. */
    val flags: List<String> = emptyList(),
    /** Its extras (the "Extras" / "Bonus" folder), each played on its own; never part of [playlist]. */
    val extras: List<PlayableFile> = emptyList(),
    /** A documentary or film (spec 013): subtitles may come on by themselves (spec 014). */
    val film: Boolean = false,
    /** A home video (spec 018): Play next stays among home videos. */
    val home: Boolean = false,
    /** The band's members for this concert (spec 017); null from an older Mac or snapshot. */
    val members: TvMembers? = null,
) {
    /** The flag's reasons, also from an older Mac that only knows "chapters flagged". */
    val flagReasons: List<String> get() = flags.ifEmpty { if (chaptersFlagged) listOf(FlagReason.Chapters.key) else emptyList() }
    val show get() = title ?: venue

    /** The first file's sound ("Dolby Digital 5.1"): the format label without the container and picture codec. */
    val soundLabel: String? get() = playlist.firstOrNull()?.let { soundLabel(it.audioCodec, it.audioChannels) }

    /** "Nov 18, 1994 · Madison Square Garden, New York" style line (the date in the TV's language). */
    val metaLine: String
        get() {
            // The venue is already the show line when there's no title, and often repeats the title ("Kiss: Unplugged").
            val t = title
            val place = venue?.takeIf { t != null && !sameShow(it, t) }
            return listOfNotNull(date.prettyDate(), listOfNotNull(place, city).joinToString(", ").ifBlank { null }).joinToString(" · ")
        }

    /** "Ghost — 2024 · The Forum, LA" */
    val heading get() = listOfNotNull(artist ?: title, listOfNotNull(date.prettyDate(), listOfNotNull(venue, city).joinToString(", ").ifBlank { null }).joinToString(" · ").ifBlank { null })
        .joinToString(" — ")
}

private fun squash(s: String) = s.lowercase().filter { it.isLetterOrDigit() }

/** "Kiss: Unplugged" vs "Unplugged", "X (Live From Y)" vs "X – Live From Y": the venue only repeats the show. */
internal fun sameShow(venue: String, title: String): Boolean {
    val v = squash(venue)
    val t = squash(title)
    return t.isNotEmpty() && (v.endsWith(t) || t.endsWith(v) || v.contains(t) || t.contains(v))
}

@Serializable
data class Samples(val items: List<ConcertDetail>)

/** A concert in a row (contracts/tv-api.md ConcertSummary). */
@Serializable
data class ConcertSummary(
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
    val progress: Progress? = null,
) {
    /** The show's name: the matched title, else the venue. */
    val show get() = title ?: venue

    /** Same line as [ConcertDetail.metaLine]. */
    val metaLine: String
        get() {
            val t = title
            val place = venue?.takeIf { t != null && !sameShow(it, t) }
            return listOfNotNull(date.prettyDate(), listOfNotNull(place, city).joinToString(", ").ifBlank { null }).joinToString(" · ")
        }
}

@Serializable
data class Shelf(val id: String, val title: String, val items: List<ConcertSummary>)

@Serializable
data class CatalogPage(val items: List<ConcertSummary> = emptyList(), val total: Int = 0, val page: Int = 1, val pageCount: Int = 1)

@Serializable
data class GenreCount(val genre: String, val count: Int)

@Serializable
data class Browse(
    val genres: List<GenreCount> = emptyList(),
    val total: Int = 0,
    val rails: List<Shelf> = emptyList(),
    val sounds: List<SoundCount> = emptyList(),
    /** The rest of the web's Filters panel (absent from older Macs: those sections hide). */
    val qualities: List<QualityCount> = emptyList(),
    val decades: List<DecadeCount> = emptyList(),
    val types: TypeCounts = TypeCounts(),
)

/** A picture tier (the Mac's QUALITY_TIERS: "4K", "Full HD", "HD", "SD") and how many concerts have it. */
@Serializable
data class QualityCount(val quality: String, val count: Int)

/** A decade (1980 = the 1980s) and how many concerts are from it. */
@Serializable
data class DecadeCount(val decade: Int, val count: Int)

/** Concert recordings and documentaries / movies (the Type filter shows only when there are both). */
@Serializable
data class TypeCounts(val concert: Int = 0, val film: Int = 0)

/** The Picture filter: the Mac's tiers and the web URL keys (?quality=fhd), best first. */
enum class Picture(val tier: String, val urlKey: String) {
    Uhd("4K", "4k"), FullHd("Full HD", "fhd"), Hd("HD", "hd"), Sd("SD", "sd");

    companion object {
        fun of(tier: String?) = entries.firstOrNull { it.tier == tier }
    }
}

/** The Type filter (?type=concert / film). */
enum class Kind(val urlKey: String) { Concert("concert"), Film("film") }

/** A sound filter tag (the Mac's SOUND_TAGS) and how many concerts have it. */
@Serializable
data class SoundCount(val sound: String, val count: Int)

/** Sound filter tags: the Mac's names and the web URL keys (?sound=51), in display order. */
enum class SoundTag(val tag: String, val urlKey: String) {
    Immersive("immersive", "atmos"), Ch71("7.1", "71"), Ch51("5.1", "51"), Stereo("stereo", "stereo"), Dts("dts", "dts"), Lossless("lossless", "lossless"), HiRes("hires", "hires");

    companion object {
        fun of(tag: String) = entries.firstOrNull { it.tag == tag }
    }
}

/** The web catalog's sort choices the TV offers, cycled by one button. */
enum class BrowseSort(val sort: String, val dir: String) { Newest("date", "desc"), Oldest("date", "asc"), Added("added", "desc"), Artist("artist", "asc") }

/** The Concerts tab's filters: the web catalog's Filters panel and its URL state. */
data class BrowseFilters(
    /** Band genres (any of them, case-insensitive). */
    val genres: Set<String> = emptySet(),
    val sort: BrowseSort = BrowseSort.Newest,
    val group: Boolean = true,
    val list: Boolean = false,
    /** Sound tags (any of them). */
    val sound: Set<SoundTag> = emptySet(),
    /** Picture tiers (any of them). */
    val picture: Set<Picture> = emptySet(),
    /** Decades (any of them), 1980 = the 1980s. */
    val decades: Set<Int> = emptySet(),
    val kind: Kind? = null,
) {
    /** How many filters are on (the Filters button's count); My list counts as one, as on the web. */
    val active: Int get() = genres.size + sound.size + picture.size + decades.size + (if (kind != null) 1 else 0) + (if (list) 1 else 0)

    /** Every filter off; sort and grouping kept. */
    fun cleared() = copy(genres = emptySet(), list = false, sound = emptySet(), picture = emptySet(), decades = emptySet(), kind = null)
}

@Serializable
data class Home(
    val featured: ConcertDetail? = null,
    /** "Featured tonight": the hero's concerts of the day (spec 009); older Macs send only [featured]. */
    val featuredList: List<ConcertDetail> = emptyList(),
    val shelves: List<Shelf> = emptyList(),
) {
    /** The hero's concerts: the list, or the one featured concert from an older Mac. */
    val heroes: List<ConcertDetail> get() = featuredList.ifEmpty { listOfNotNull(featured) }
}

@Serializable
data class ApiErrorBody(val error: String)

private val AUDIO_CODECS = mapOf(
    "aac" to "AAC", "ac3" to "Dolby Digital", "eac3" to "Dolby Digital Plus", "truehd" to "Dolby TrueHD", "dts" to "DTS",
    "flac" to "FLAC", "mp3" to "MP3", "mp2" to "MP2", "pcm_bluray" to "PCM", "pcm_s16le" to "PCM", "pcm_s24le" to "PCM",
    "alac" to "ALAC", "opus" to "Opus", "vorbis" to "Vorbis",
)

/** "DTS 5.1", "AAC Stereo": the codec as the Mac's format label names it (src/lib/tv/present.ts), then the channels. */
fun soundLabel(codec: String?, channels: Int?): String? {
    val name = codec?.let { AUDIO_CODECS[it] ?: it.uppercase() }
    val layout = when {
        channels == null || channels <= 0 -> null
        channels == 1 -> "Mono"
        channels == 2 -> "Stereo"
        else -> "${channels - 1}.1"
    }
    return listOfNotNull(name, layout).joinToString(" ").ifBlank { null }
}

/** A band member tile (spec 017 contracts/members.md): [photo] is a 480 px portrait, else [initials] on a [tone] tint. */
@Serializable
data class TvMember(
    val id: String,
    val name: String,
    val roles: List<String> = emptyList(),
    val photo: String? = null,
    val initials: String = "",
    val tone: Int = 1,
)

/** "In this concert" ([kind] "lineup") or "Members" ("current"); [more] were left out of [list]. */
@Serializable
data class TvMembers(
    val kind: String = "lineup",
    val list: List<TvMember> = emptyList(),
    val more: Int = 0,
)
