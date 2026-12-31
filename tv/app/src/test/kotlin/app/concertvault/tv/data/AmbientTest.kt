package app.concertvault.tv.data

import app.concertvault.tv.data.search.IndexConcert
import kotlin.random.Random
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AmbientTest {
    private fun c(id: String, ambient: Boolean = true, sound: List<String> = emptyList(), codec: String? = null, plays: Int = 0) =
        IndexConcert(id = id, ambient = if (ambient) "art/$id-lg.webp" else null, sound = sound, audioCodec = codec, playCount = plays)

    @Test
    fun onlyConcertsWithAGoodBackdrop() {
        assertEquals(listOf("a"), Ambient.pool(listOf(c("a"), c("b", ambient = false)), betterSound = false).map { it.id })
    }

    @Test
    fun everyBackgroundAlsoTakesBackdropsThatArentSharp() {
        val plain = IndexConcert(id = "band", backdrop = "art/band-photo.webp")
        val none = IndexConcert(id = "none")
        val home = IndexConcert(id = "home", backdrop = "art/h.webp", home = true)
        val pool = Ambient.pool(listOf(c("sharp"), plain, none, home), betterSound = false, anyBackdrop = true)
        assertEquals(listOf("sharp", "band"), pool.map { it.id })
        // What the screensaver shows: the sharp one's own, else the plain backdrop.
        assertEquals(listOf("art/sharp-lg.webp", "art/band-photo.webp"), pool.map { it.ambient })
        // Off: only the sharp one, as before.
        assertEquals(listOf("sharp"), Ambient.pool(listOf(c("sharp"), plain), betterSound = false).map { it.id })
    }

    @Test
    fun betterSoundKeepsSurroundAndDts() {
        val all = listOf(c("stereo", sound = listOf("stereo")), c("51", sound = listOf("5.1")), c("dts", codec = "dts"), c("atmos", sound = listOf("immersive")))
        assertEquals(listOf("51", "dts", "atmos"), Ambient.pool(all, betterSound = true).map { it.id })
    }

    @Test
    fun betterSoundFallsBackWhenNoneQualify() {
        assertEquals(listOf("a"), Ambient.pool(listOf(c("a", sound = listOf("stereo"))), betterSound = true).map { it.id })
    }

    @Test
    fun orderKeepsEveryConcertOnce() {
        val pool = (1..20).map { c("c$it", plays = it % 2) }
        val ordered = Ambient.order(pool, Random(7))
        assertEquals(pool.map { it.id }.toSet(), ordered.map { it.id }.toSet())
        assertEquals(pool.size, ordered.size)
    }

    @Test
    fun bestSoundIsOneSummary() {
        fun best(sound: List<String>, codec: String? = null) = Ambient.bestSound(c("x", sound = sound, codec = codec)) { it.uppercase() }
        assertEquals("Dolby Atmos", best(listOf("immersive", "7.1", "lossless", "hires"), "truehd"))
        assertEquals("DTS:X", best(listOf("immersive", "7.1"), "dts"))
        assertEquals("IMMERSIVE", best(listOf("immersive")))
        assertEquals("DTS-HD 7.1", best(listOf("7.1", "lossless"), "dts"))
        assertEquals("DTS 5.1", best(listOf("5.1"), "dts"))
        assertEquals("Dolby TrueHD 5.1", best(listOf("5.1", "lossless"), "truehd"))
        assertEquals("5.1", best(listOf("5.1"), "ac3"))
        assertEquals("HIRES", best(listOf("stereo", "lossless", "hires"), "flac"))
        assertEquals("LOSSLESS", best(listOf("stereo", "lossless"), "flac"))
        assertEquals("STEREO", best(listOf("stereo"), "aac"))
        assertNull(best(emptyList(), "aac"))
    }
}
