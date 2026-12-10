package app.concertvault.tv.data.history

import app.concertvault.tv.data.Song
import java.io.File
import java.nio.file.Files
import java.time.Instant
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SessionTrackerTest {
    private val songs = listOf(
        Song(1, "Opening", 0, 0.0),
        Song(2, "Run to You", 0, 100.0),
        Song(3, "Heaven", 0, 400.0),
        Song(4, "Summer of '69", 1, 0.0),
    )
    private val start = Instant.parse("2026-12-09T20:00:00Z")

    private fun tracker(total: Double? = 1000.0) =
        SessionTracker("c1", songs, listOf(600.0, 400.0), total, start, newId = { "id-1" })

    /** Plays from [from] to [to] seconds of [file] in 250 ms ticks; returns the clock afterwards. */
    private fun SessionTracker.play(file: Int, from: Double, to: Double, clockMs: Long): Long {
        var ms = clockMs
        var pos = from
        tick(file, pos, true, ms)
        while (pos < to) {
            pos = minOf(to, pos + 0.25)
            ms += 250
            tick(file, pos, true, ms)
        }
        return ms
    }

    @Test
    fun shortPlaybackIsNotAViewing() {
        val t = tracker()
        t.play(0, 0.0, 20.0, 1_000)
        assertNull(t.finish())
    }

    @Test
    fun pausesAndSeeksAddNothing() {
        val t = tracker()
        var ms = t.play(0, 0.0, 60.0, 1_000)
        // Paused for an hour: position doesn't move, clock does.
        t.tick(0, 60.0, false, ms + 3_600_000)
        ms += 3_600_000
        // Seek forward 200 s in one tick: not played.
        t.tick(0, 260.0, true, ms + 250)
        ms += 250
        ms = t.play(0, 260.0, 290.0, ms)
        assertEquals(90.0, t.played, 0.5)
    }

    @Test
    fun songsReachedByTimeOrByRunningPastTheirEnd() {
        val t = tracker()
        // Opening: 0–100 fully (crossed into Run to You), Run to You only 10 s, then a seek to Heaven for 40 s.
        var ms = t.play(0, 0.0, 110.0, 1_000)
        t.tick(0, 400.0, true, ms + 250)
        ms += 250
        t.play(0, 400.0, 440.0, ms)
        val s = t.finish(start.plusSeconds(600))!!
        assertEquals(listOf("Opening", "Heaven"), s.songs.map { it.title })
        assertEquals("2026-12-09T20:00:00.000Z", s.startedAt)
        assertEquals("2026-12-09T20:10:00.000Z", s.endedAt)
        assertFalse(s.finished)
    }

    @Test
    fun nextFileAfterTheEndCountsTheLastSongAndFinishes() {
        val t = tracker()
        var ms = t.play(0, 560.0, 599.0, 1_000)
        ms = t.play(1, 0.0, 380.0, ms + 250)
        val s = t.finish()!!
        assertTrue(s.songs.any { it.title == "Heaven" })
        assertTrue(s.songs.any { it.title == "Summer of '69" })
        assertTrue(s.finished) // furthest 980 of 1000
    }

    @Test
    fun storeKeepsUndeliveredAndMarksDelivered() {
        val dir = Files.createTempDirectory("sessions").toFile()
        val store = SessionStore(File(dir, "sessions.json"))
        val a = Session("A", "c1", "2026-12-09T20:00:00.000Z", "2026-12-09T21:00:00.000Z", 100.0, 100.0)
        val b = a.copy(id = "B", concertId = "c2", endedAt = "2026-12-09T22:00:00.000Z")
        store.add(a)
        store.add(b)
        store.add(a)
        assertEquals(listOf("c2", "c1"), store.recentConcertIds())
        store.markDelivered(listOf("a"))
        assertEquals(listOf("B"), store.pending().map { it.id })
        // Survives a restart.
        assertEquals(2, SessionStore(File(dir, "sessions.json")).all().size)
    }
}
