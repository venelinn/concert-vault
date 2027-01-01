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

/** One viewing as the stats count it (the Mac's `StatsSession`, src/lib/history/tv-stats.ts). */
data class StatsSession(
    val concertId: String,
    val startedAt: java.time.Instant,
    val seconds: Double,
    /** Documentary or movie. */
    val film: Boolean,
    val artistKey: String?,
    val artist: String?,
)

/**
 * The stats screen's numbers worked out on the TV, for a TV showing its own library (spec 005: no Manager
 * to do it): a port of the Mac's `summarize` (src/lib/history/tv-stats.ts). Times of day and weekdays are
 * the TV's local time. Artwork is added by the caller.
 */
object StatsMath {
    fun summarize(sessions: List<StatsSession>, songs: Int, days: Int, zone: java.time.ZoneId = java.time.ZoneId.systemDefault()): TvStats {
        val heat = List(7) { DoubleArray(24) }
        var seconds = 0.0
        var filmSeconds = 0.0
        class Band(val name: String) { var seconds = 0.0; val concerts = LinkedHashMap<String, Double>() }
        val byArtist = LinkedHashMap<String, Band>()
        for (s in sessions) {
            val t = s.startedAt.atZone(zone)
            heat[t.dayOfWeek.value - 1][t.hour] += s.seconds
            seconds += s.seconds
            if (s.film) filmSeconds += s.seconds
            s.artistKey?.let { key ->
                val a = byArtist.getOrPut(key) { Band(s.artist ?: key) }
                a.seconds += s.seconds
                a.concerts[s.concertId] = (a.concerts[s.concertId] ?: 0.0) + s.seconds
            }
        }
        val dayTotals = heat.map { it.sum() }
        val hourTotals = (0 until 24).map { h -> heat.sumOf { it[h] } }
        var bestHour = 0
        var bestWindow = -1.0
        for (h in 0 until 24) {
            val w = (0..3).sumOf { hourTotals[(h + it) % 24] }
            if (w > bestWindow) { bestWindow = w; bestHour = h }
        }
        val top = byArtist.entries.sortedByDescending { it.value.seconds }.take(5).map { (key, a) ->
            TopArtist(
                artistKey = key,
                name = a.name,
                seconds = Math.round(a.seconds).toDouble(),
                share = if (seconds > 0) Math.round(a.seconds / seconds * 100).toInt() else 0,
                concertIds = a.concerts.entries.sortedByDescending { it.value }.map { it.key },
            )
        }
        return TvStats(
            days = days,
            seconds = Math.round(seconds).toDouble(),
            viewings = sessions.size,
            concerts = sessions.map { it.concertId }.toSet().size,
            artists = byArtist.size,
            songs = songs,
            concertSeconds = Math.round(seconds - filmSeconds).toDouble(),
            filmSeconds = Math.round(filmSeconds).toDouble(),
            busiestDay = if (seconds > 0) dayTotals.indexOf(dayTotals.max()) else null,
            busiestHours = if (seconds > 0) listOf(bestHour, (bestHour + 4) % 24) else null,
            averageSeconds = if (sessions.isNotEmpty()) Math.round(seconds / sessions.size).toDouble() else 0.0,
            heat = heat.map { row -> row.map { Math.round(it).toDouble() } },
            top = top,
        )
    }
}
