package app.concertvault.tv.player

import app.concertvault.tv.data.ConcertSummary
import app.concertvault.tv.data.Progress
import app.concertvault.tv.data.Song
import app.concertvault.tv.data.search.IndexConcert
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.random.Random

class PlayNextTest {
    private fun song(n: Int, title: String, start: Double, file: Int = 0) = Song(n, title, file, start)

    @Test fun `the card shows 15 s before the end without credits`() {
        assertEquals(1785.0, PlayNext.cueAt(listOf(song(1, "Roxanne", 0.0)), listOf(0.0), 1800.0)!!, 0.01)
    }

    @Test fun `a credits chapter near the end starts the card`() {
        val songs = listOf(song(1, "Intro", 0.0), song(2, "Desert Rose", 600.0), song(3, "End Credits", 1650.0))
        assertEquals(1650.0, PlayNext.cueAt(songs, listOf(0.0), 1800.0)!!, 0.01)
        // On a later disc: that disc's start plus the chapter's.
        assertEquals(3500.0, PlayNext.cueAt(listOf(song(1, "Générique de fin", 500.0, file = 1)), listOf(0.0, 3000.0), 3700.0)!!, 0.01)
    }

    @Test fun `credits early on or a song named like them don't count`() {
        assertEquals(1785.0, PlayNext.cueAt(listOf(song(1, "Credits", 60.0)), listOf(0.0), 1800.0)!!, 0.01)
        assertTrue(!PlayNext.isCredits("Credit Card Blues"))
        assertTrue(PlayNext.isCredits("Closing credits"))
        assertTrue(PlayNext.isCredits("Abspann"))
        assertTrue(PlayNext.isCredits("22. Credits"))
        assertTrue(PlayNext.isCredits("End Credits (Stairway to Heaven)"))
        assertTrue(!PlayNext.isCredits("21. Je veux"))
    }

    @Test fun `no length, no card`() {
        assertNull(PlayNext.cueAt(emptyList(), listOf(0.0), null))
    }

    private fun idx(id: String, artist: String, date: String?) = IndexConcert(id = id, artist = artist, date = date)
    private fun card(id: String, played: Double? = null, inList: Boolean = false) =
        ConcertSummary(id = id, mediaType = "video", available = true, inMyList = inList, progress = played?.let { Progress(it, 1000.0, false) })

    private val index = listOf(
        idx("s1", "Sting", "1985-01-01"), idx("s2", "Sting", "2001-09-11"), idx("s3", "Sting", "2026-06-01"),
        idx("u2", "U2", "1993-01-01"), idx("ac", "AC/DC", "1991-01-01"),
    )

    @Test fun `the same artist's next concert by date, wrapping round`() {
        assertEquals("s3", PlayNext.pick("s2", "sting", "2001-09-11", index, emptyList(), { false }))
        assertEquals("s1", PlayNext.pick("s3", "sting", "2026-06-01", index, emptyList(), { false }))
        assertEquals("s2", PlayNext.pick("s3", "sting", "2026-06-01", index, emptyList(), { it == "s1" }))
        // Pantheon (2026) → Sounds Like Art (2026), not back to 1985.
        val year = listOf(idx("p", "Sting", "2026"), idx("a", "Sting", "2026"), idx("o", "Sting", "1985"))
        assertEquals("a", PlayNext.pick("p", "sting", "2026", year, emptyList(), { false }))
    }

    @Test fun `then Continue watching, then My list, then any unwatched`() {
        val shelves = listOf(card("ac", inList = true), card("u2", played = 300.0))
        assertEquals("u2", PlayNext.pick("x", "queen", "1986", index, shelves, { false }))
        assertEquals("ac", PlayNext.pick("x", "queen", "1986", index, listOf(card("ac", inList = true)), { false }))
        val any = PlayNext.pick("x", "queen", "1986", index, emptyList(), { it != "u2" }, Random(1))
        assertEquals("u2", any)
        assertNull(PlayNext.pick("x", null, null, index, emptyList(), { true }))
    }

    @Test fun `various artists is not an artist`() {
        assertNull(PlayNext.key("Various Artists"))
        assertEquals("sting", PlayNext.key(" Sting "))
    }
}
