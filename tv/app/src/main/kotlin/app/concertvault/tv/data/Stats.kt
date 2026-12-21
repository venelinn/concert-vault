package app.concertvault.tv.data

import kotlinx.serialization.Serializable

/** A band watched most in the period (GET /stats, contracts/tv-api.md "Stats"). */
@Serializable
data class TopArtist(
    val artistKey: String,
    val name: String,
    val seconds: Double,
    /** Share of all time watched, 0–100. */
    val share: Int,
    val genre: String? = null,
    val backdrop: String? = null,
    val concertIds: List<String> = emptyList(),
    val posters: List<String> = emptyList(),
)

/** What was watched in the last [days] days: worked out on the Mac from every TV's viewings. */
@Serializable
data class TvStats(
    val days: Int,
    val seconds: Double = 0.0,
    val viewings: Int = 0,
    val concerts: Int = 0,
    val artists: Int = 0,
    val songs: Int = 0,
    val concertSeconds: Double = 0.0,
    val filmSeconds: Double = 0.0,
    /** 0 = Monday … 6 = Sunday. */
    val busiestDay: Int? = null,
    /** [from, to) hours of the day. */
    val busiestHours: List<Int>? = null,
    val averageSeconds: Double = 0.0,
    /** Seconds by weekday (Monday first) and hour. */
    val heat: List<List<Double>> = emptyList(),
    val top: List<TopArtist> = emptyList(),
)

val STATS_PERIODS = listOf(7, 30, 180)
