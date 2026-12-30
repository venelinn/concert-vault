package app.concertvault.tv.data.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Stable ids for scanned concerts (spec 005 contracts/concertio-folder.md "Concert ids"). */
class ConcertIdsTest {
    @Test
    fun concertIdShape() {
        val id = ConcertIds.concert("Concerts", "Pink Floyd - Pulse (1994)")
        assertTrue(id, Regex("^lib-[0-9a-f]{16}$").matches(id))
    }

    @Test
    fun sameConcertSameIdOnEveryTv() {
        // Two TVs, or one TV after a reset, compute the same id from the same share and path.
        assertEquals(ConcertIds.concert("Concerts", "Live/Pink Floyd - Pulse"), ConcertIds.concert("Concerts", "Live/Pink Floyd - Pulse"))
    }

    @Test
    fun keyIsNormalized() {
        val base = ConcertIds.concert("Concerts", "Sigur Rós - 2008")
        assertEquals(base, ConcertIds.concert("concerts", "/Sigur Rós - 2008/"))
        // NFD "o" + combining acute equals NFC "ó".
        assertEquals(base, ConcertIds.concert("Concerts", "Sigur Rós - 2008"))
        assertEquals(base, ConcertIds.concert("Concerts", "SIGUR RÓS - 2008"))
    }

    @Test
    fun differentPathsDifferentIds() {
        assertNotEquals(ConcertIds.concert("Concerts", "A"), ConcertIds.concert("Concerts", "B"))
        assertNotEquals(ConcertIds.concert("Concerts", "A"), ConcertIds.concert("Video", "A"))
    }

    @Test
    fun locationKey() {
        assertEquals("concerts/live/pink floyd", ConcertIds.locationKey("Concerts", "/Live/Pink Floyd/"))
    }

    @Test
    fun otherIdsHavePrefixes() {
        assertTrue(ConcertIds.folder("Concerts", "Live").startsWith("lf-"))
        assertTrue(ConcertIds.file("Concerts", "Live/a.mkv").startsWith("mf-"))
        assertTrue(ConcertIds.art("local:Concerts/Live/poster.jpg", 10, 0).startsWith("art-"))
        assertNotEquals(ConcertIds.art("local:x", 10, 0), ConcertIds.art("local:x", 11, 0))
    }
}
