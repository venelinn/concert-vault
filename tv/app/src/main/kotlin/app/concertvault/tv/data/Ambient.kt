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

    /**
     * The concerts to show; with [betterSound] only those with surround sound, unless there are none. With
     * [anyBackdrop] every concert with a backdrop counts, sharp or not (a TV's own library grades none, and a
     * catalog leaves out band photos and small pictures); its backdrop is then what the screensaver shows.
     */
    fun pool(concerts: List<IndexConcert>, betterSound: Boolean, anyBackdrop: Boolean = false): List<IndexConcert> {
        val all = if (anyBackdrop) {
            concerts.filter { !it.home && (it.ambient ?: it.backdrop) != null }.map { it.copy(ambient = it.ambient ?: it.backdrop) }
        } else {
            concerts.filter { it.ambient != null && !it.home }
        }
        if (!betterSound) return all
        return all.filter(::betterSound).ifEmpty { all }
    }

    /** A shuffle where a concert never played comes up about twice as early as one already watched. */
    fun order(pool: List<IndexConcert>, random: Random = Random.Default): List<IndexConcert> =
        pool.map { it to random.nextDouble() * if (it.playCount == 0) 1.0 else 0.5 }.sortedByDescending { it.second }.map { it.first }

    /**
     * The one best thing about the sound, for a single badge: Dolby Atmos / DTS:X, then DTS-HD (DTS
     * lossless, i.e. DTS-HD MA), DTS or Dolby TrueHD with the channels ("DTS-HD 7.1"), then 5.1 / 7.1,
     * Hi-Res, Lossless, Stereo. [label] names "immersive", "hires", "lossless" and "stereo".
     */
    fun bestSound(c: IndexConcert, label: (String) -> String?): String? {
        val tags = c.sound
        val codec = c.audioCodec?.lowercase()
        val channels = listOf("7.1", "5.1").firstOrNull { it in tags }
        fun withChannels(name: String) = listOfNotNull(name, channels).joinToString(" ")
        return when {
            "immersive" in tags -> when (codec) {
                "truehd", "eac3" -> "Dolby Atmos"
                "dts" -> "DTS:X"
                else -> label("immersive")
            }
            codec == "dts" -> withChannels(if ("lossless" in tags) "DTS-HD" else "DTS")
            codec == "truehd" -> withChannels("Dolby TrueHD")
            channels != null -> channels
            "hires" in tags -> label("hires")
            "lossless" in tags -> label("lossless")
            "stereo" in tags -> label("stereo")
            else -> null
        }
    }
}
