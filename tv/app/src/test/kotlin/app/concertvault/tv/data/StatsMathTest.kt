package app.concertvault.tv.data

import app.concertvault.tv.data.history.Session
import app.concertvault.tv.data.history.SessionSong
import app.concertvault.tv.data.history.SessionStore
import app.concertvault.tv.data.nas.ConcertNas
import app.concertvault.tv.data.nas.NasCatalog
import app.concertvault.tv.data.nas.NasSource
import app.concertvault.tv.data.nas.SnapshotStore
import app.concertvault.tv.data.nas.ViewingLog
import java.nio.file.Files
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneOffset
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** The stats a TV showing its own library works out (spec 005), matched against the Mac's tests/unit/tv-stats.test.ts. */
class StatsMathTest {
    private val utc = ZoneOffset.UTC
    private fun at(y: Int, m: Int, d: Int, h: Int) = LocalDateTime.of(y, m, d, h, 0).toInstant(utc)
    private fun s(at: Instant, seconds: Double, artist: String?, id: String, film: Boolean = false) =
        StatsSession(id, at, seconds, film, artist, artist?.uppercase())

    @Test
    fun `totals, split, busiest day and hours, top bands`() {
        val stats = StatsMath.summarize(
            listOf(
                s(at(2026, 12, 19, 20), 3600.0, "u2", "a"), // Saturday 20h
                s(at(2026, 12, 19, 21), 1800.0, "u2", "b"),
                s(at(2026, 12, 15, 9), 600.0, "acdc", "c", film = true), // Tuesday 9h, a documentary
            ),
            12, 7, utc,
        )
        assertEquals(6000.0, stats.seconds, 0.0)
        assertEquals(600.0, stats.filmSeconds, 0.0)
        assertEquals(5400.0, stats.concertSeconds, 0.0)
        assertEquals(5, stats.busiestDay)
        assertEquals(listOf(18, 22), stats.busiestHours)
        assertEquals(2000.0, stats.averageSeconds, 0.0)
        assertEquals(3600.0, stats.heat[5][20], 0.0)
        assertEquals(listOf("u2" to 90, "acdc" to 10), stats.top.map { it.artistKey to it.share })
        assertEquals(listOf("a", "b"), stats.top[0].concertIds)
        assertEquals(12, stats.songs)
    }

    @Test
    fun `nothing watched`() {
        val stats = StatsMath.summarize(emptyList(), 0, 30, utc)
        assertNull(stats.busiestDay)
        assertNull(stats.busiestHours)
        assertEquals(0, stats.top.size)
    }

    @Test
    fun `a library TV counts its viewings and other TVs', without home videos or old ones, with band art`() {
        val dir = Files.createTempDirectory("stats").toFile()
        val now = Instant.parse("2027-01-01T12:00:00Z")
        val catalog = NasCatalog(
            concerts = listOf(
                ConcertNas(id = "a", artist = "U2", artistKey = "u2", mediaType = "video", available = true, poster = "art/a.webp", backdrop = "art/a-bg.webp", genres = listOf("Rock")),
                ConcertNas(id = "b", artist = "U2", artistKey = "u2", mediaType = "video", available = true, poster = "art/b.webp"),
                ConcertNas(id = "h", mediaType = "video", available = true, home = true),
            ),
            bandBackdrops = mapOf("u2" to "art/u2-band.webp"),
        )
        fun session(id: String, concert: String, started: String, played: Double, songs: List<SessionSong> = emptyList()) =
            Session(id, concert, started, started, played, played, songs = songs)
        val viewing = ViewingLog(java.io.File(dir, "viewing.json"))
        viewing.addSession(session("1", "a", "2026-12-30T20:00:00.000Z", 3600.0, listOf(SessionSong(1, "One"), SessionSong(2, "Vertigo"))))
        viewing.addSession(session("2", "h", "2026-12-30T21:00:00.000Z", 900.0)) // a home video
        viewing.addSession(session("3", "b", "2026-09-01T20:00:00.000Z", 1200.0)) // older than 30 days
        val other = ViewingLog.Change("b", "session", "2026-12-31T10:00:00.000Z", session = session("4", "b", "2026-12-31T09:00:00.000Z", 1800.0, listOf(SessionSong(1, "one"))))
        viewing.setOthers(listOf(other))
        val store = SessionStore(java.io.File(dir, "sessions.json")).apply { add(session("1", "a", "2026-12-30T20:00:00.000Z", 3600.0)) } // the same viewing
        val source = NasSource(catalog, SnapshotStore(dir), { null }, viewing, NasSource.ShelfTitles("", ""), store, localStats = true, now = { now })

        val stats = source.libraryStats(30)
        assertEquals(5400.0, stats.seconds, 0.0)
        assertEquals(2, stats.viewings)
        assertEquals(2, stats.concerts)
        assertEquals(2, stats.songs) // "One" and "one" by the same band are one song
        val u2 = stats.top.single()
        assertEquals(listOf("a", "b"), u2.concertIds)
        assertEquals("art/u2-band.webp", u2.backdrop)
        assertEquals("Rock", u2.genre)
        assertEquals(listOf("art/a.webp", "art/b.webp"), u2.posters)
        assertEquals(1200.0 + 5400.0, source.libraryStats(180).seconds, 0.0)
    }
}
