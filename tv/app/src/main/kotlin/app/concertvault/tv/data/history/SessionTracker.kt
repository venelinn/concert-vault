package app.concertvault.tv.data.history

import app.concertvault.tv.data.Song
import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.UUID
import kotlinx.serialization.Serializable

/** A song reached in a viewing (spec 007 contracts/viewing-sessions.md). */
@Serializable
data class SessionSong(val n: Int, val title: String)

/** One viewing, as sent to the Mac; [delivered] is local bookkeeping only. */
@Serializable
data class Session(
    val id: String,
    val concertId: String,
    val startedAt: String,
    val endedAt: String,
    val played: Double,
    val furthest: Double,
    val duration: Double? = null,
    val finished: Boolean = false,
    val songs: List<SessionSong> = emptyList(),
    val delivered: Boolean = false,
)

/**
 * Measures one viewing from the player's clock (spec 007 research R1). Each [tick] adds the position
 * moved since the last one, but only while playing, on the same file and at about real speed, so pauses,
 * seeks and scrubbing add nothing. A song is reached after 30 s played in it, or when playback runs
 * past its end.
 */
class SessionTracker(
    private val concertId: String,
    private val songs: List<Song>,
    /** Each playlist file's length, to place a position in the whole concert. */
    private val fileDurations: List<Double?>,
    /** The whole concert's length when known (finished = 90% of it). */
    private val total: Double?,
    private val startedAt: Instant = Instant.now(),
    private val newId: () -> String = { UUID.randomUUID().toString() },
) {
    var played = 0.0
        private set
    private var furthest = 0.0
    private var lastFile = -1
    private var lastPos = 0.0
    private var lastMs = 0L
    private val songSeconds = HashMap<Int, Double>()
    private val reached = sortedSetOf<Int>()

    fun tick(fileIndex: Int, positionSeconds: Double, playing: Boolean, nowMs: Long) {
        if (playing && lastMs > 0) {
            val wall = (nowMs - lastMs) / 1000.0
            val moved = positionSeconds - lastPos
            if (fileIndex == lastFile && moved > 0 && moved <= maxOf(2 * wall, 1.0)) {
                played += moved
                val before = songAt(lastFile, lastPos)
                val after = songAt(fileIndex, positionSeconds)
                before?.let { songSeconds[it.number] = (songSeconds[it.number] ?: 0.0) + moved }
                // Played across a song boundary: the earlier song ran to its end.
                if (before != null && after != null && before.number != after.number) reached += before.number
                before?.let { if ((songSeconds[it.number] ?: 0.0) >= SONG_SECONDS) reached += it.number }
            } else if (fileIndex == lastFile + 1 && lastFile >= 0) {
                // The next file started by itself: the last file's song ran to its end.
                val end = fileDurations.getOrNull(lastFile)
                if (end != null && end - lastPos < 3.0) songAt(lastFile, lastPos)?.let { reached += it.number }
            }
        }
        furthest = maxOf(furthest, across(fileIndex, positionSeconds))
        lastFile = fileIndex
        lastPos = positionSeconds
        lastMs = nowMs
    }

    /** Play next skipped the credits: the concert counts as played to its end ([total] seconds). */
    fun reachEnd(total: Double) {
        furthest = maxOf(furthest, total)
    }

    /** The viewing, or null when less than [MIN_SECONDS] were played (opened by mistake). */
    fun finish(endedAt: Instant = Instant.now()): Session? {
        if (played < MIN_SECONDS) return null
        val finished = total != null && total > 0 && furthest >= WATCHED_SHARE * total
        return Session(
            id = newId(),
            concertId = concertId,
            startedAt = STAMP.format(startedAt),
            endedAt = STAMP.format(if (endedAt.isBefore(startedAt)) startedAt else endedAt),
            played = played,
            furthest = furthest,
            duration = total,
            finished = finished,
            songs = reached.mapNotNull { n -> songs.firstOrNull { it.number == n }?.let { SessionSong(n, it.title) } },
        )
    }

    private fun songAt(fileIndex: Int, position: Double): Song? =
        songs.lastOrNull { it.fileIndex < fileIndex || (it.fileIndex == fileIndex && it.startSeconds <= position + 0.5) }

    private fun across(fileIndex: Int, position: Double): Double =
        fileDurations.take(fileIndex.coerceAtLeast(0)).sumOf { it ?: 0.0 } + position

    companion object {
        const val MIN_SECONDS = 30.0
        const val SONG_SECONDS = 30.0
        const val WATCHED_SHARE = 0.9
        val STAMP: DateTimeFormatter = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'").withZone(ZoneOffset.UTC)
    }
}
