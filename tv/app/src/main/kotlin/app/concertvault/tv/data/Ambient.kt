package app.concertvault.tv.data

import app.concertvault.tv.data.search.IndexConcert
import kotlin.random.Random

/**
 * What the screensaver suggests (spec 008): concerts whose backdrop is good enough for a full screen
 * (the Mac decides: a real picture, Full HD or more, filling the frame), shuffled with the ones not
 * watched yet first more often.
 */
object Ambient {
    /** Sound tags that count as better sound. */
    private val SURROUND = setOf("immersive", "7.1", "5.1")
    /** Codecs that count as better sound even when the channel count is unknown. */
    private val RICH_CODECS = setOf("dts", "truehd")

    fun betterSound(c: IndexConcert): Boolean =
        c.sound.any { it in SURROUND } || c.audioCodec?.lowercase() in RICH_CODECS

    /** The concerts to show; with [betterSound] only those with surround sound, unless there are none. */
    fun pool(concerts: List<IndexConcert>, betterSound: Boolean): List<IndexConcert> {
        val all = concerts.filter { it.ambient != null }
        if (!betterSound) return all
        return all.filter(::betterSound).ifEmpty { all }
    }

    /** A shuffle where a concert never played comes up about twice as early as one already watched. */
    fun order(pool: List<IndexConcert>, random: Random = Random.Default): List<IndexConcert> =
        pool.map { it to random.nextDouble() * if (it.playCount == 0) 1.0 else 0.5 }.sortedByDescending { it.second }.map { it.first }

    /** Badges for the sound: "Dolby Atmos / DTS:X", "7.1", "DTS"… (labels from [label]). */
    fun soundBadges(c: IndexConcert, label: (String) -> String?): List<String> = buildList {
        c.sound.filter { it in SURROUND || it == "lossless" || it == "hires" }.mapNotNullTo(this, label)
        codecLabel(c.audioCodec)?.let(::add)
    }.distinct()

    /** The codecs worth naming on screen; plain ones (AAC, MP3, PCM) get no badge. */
    fun codecLabel(codec: String?): String? = when (codec?.lowercase()) {
        "dts" -> "DTS"
        "truehd" -> "Dolby TrueHD"
        "eac3" -> "Dolby Digital Plus"
        "ac3" -> "Dolby Digital"
        else -> null
    }
}
