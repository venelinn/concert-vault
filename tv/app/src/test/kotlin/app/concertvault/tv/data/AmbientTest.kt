package app.concertvault.tv.data

import app.concertvault.tv.data.search.IndexConcert
import kotlin.random.Random
import org.junit.Assert.assertEquals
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
    fun badgesNameSurroundAndCodec() {
        val badges = Ambient.soundBadges(c("x", sound = listOf("5.1", "stereo", "lossless"), codec = "dts")) { it.uppercase() }
        assertEquals(listOf("5.1", "LOSSLESS", "DTS"), badges)
        assertTrue(Ambient.soundBadges(c("y", codec = "aac")) { it }.isEmpty())
    }
}
