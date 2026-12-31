package app.concertvault.tv.data.library

import app.concertvault.tv.data.library.lookup.LibraryHttp
import app.concertvault.tv.data.library.lookup.Match
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

/** Online lookups (spec 005 US4, FR-013–FR-016a, SC-006, research S6). */
class LookupTest {
    @Test
    fun everyRequestIsRefusedWhileLookupsAreOff() {
        val http = LibraryHttp(enabled = { false })
        try {
            http.json("https://musicbrainz.org/ws/2/artist/?query=x&fmt=json")
            fail("a request went out with lookups off")
        } catch (_: LibraryHttp.Refused) {
        }
        try {
            http.download("https://coverartarchive.org/release-group/x/front-1200", File.createTempFile("lookup", ".jpg"))
            fail("a download went out with lookups off")
        } catch (_: LibraryHttp.Refused) {
        }
    }

    /** A fake server: answers every request with [code] and [body], without the network. */
    private fun answering(code: Int, body: String = "{}") = LibraryHttp(
        enabled = { true },
        client = okhttp3.OkHttpClient.Builder().addInterceptor { chain ->
            okhttp3.Response.Builder().request(chain.request()).protocol(okhttp3.Protocol.HTTP_1_1).code(code).message("x")
                .body(okhttp3.ResponseBody.create(null, body)).build()
        }.build(),
        sleep = {},
    )

    @Test
    fun aBusyServiceIsAFailureNotNothingFound() {
        try {
            answering(503).json("https://musicbrainz.org/ws/2/release-group/?query=x")
            fail("503 must not read as nothing found")
        } catch (_: LibraryHttp.Failed) {
        }
        assertNull(answering(404).json("https://en.wikipedia.org/api/rest_v1/page/summary/Nobody"))
        assertEquals("1", (answering(200, """{"a":1}""").json("https://musicbrainz.org/x") as kotlinx.serialization.json.JsonObject)["a"].toString())
        // A missing image is just left out.
        assertEquals(false, answering(500).download("https://coverartarchive.org/x", File.createTempFile("lookup", ".jpg")))
    }

    @Test
    fun wikimediaGetsTheProjectPageInItsUserAgent() {
        assertTrue("github.com" in LibraryHttp.userAgent("en.wikipedia.org"))
        // MusicBrainz asks for a contact too; everyone else gets the generic one.
        assertTrue("github.com" in LibraryHttp.userAgent("musicbrainz.org"))
        assertTrue("github.com" !in LibraryHttp.userAgent("www.theaudiodb.com"))
    }

    /** SC-006: the library and its screens reach the internet only through LibraryHttp. */
    @Test
    fun noOtherHttpClientInTheLibrary() {
        val roots = listOf(File("src/main/kotlin/app/concertvault/tv/data/library"))
        val offenders = roots.flatMap { it.walkTopDown().filter { f -> f.isFile && f.extension == "kt" } }
            .filter { it.name != "LibraryHttp.kt" }
            .filter { f -> f.readText().let { "OkHttpClient" in it || "HttpURLConnection" in it || "URL(\"http" in it } }
            .map { it.name }
        assertEquals(emptyList<String>(), offenders)
    }

    @Test
    fun titleScoreIgnoresFillerWords() {
        assertEquals(1.0, Match.titleScore("Live at Pompeii", "Pompeii"), 0.001)
        assertTrue(Match.titleScore("Pulse", "Delicate Sound of Thunder") < 0.6)
    }

    @Test
    fun movieNeedsTitleYearAndArtist() {
        val pulse = Match.Movie(1, "Pink Floyd: Pulse", "1995-06-01", "/p.jpg", null, "Pink Floyd live at Earls Court")
        val ballet = Match.Movie(2, "Pulse", "1995-01-01", "/b.jpg", null, "A ballet")
        val late = Match.Movie(3, "Pink Floyd: Pulse", "2006-01-01", "/l.jpg", null, "Pink Floyd")
        assertEquals(1L, Match.pickMovie(listOf(ballet, pulse), "Pink Floyd", "Pulse", 1994)?.id)
        assertNull(Match.pickMovie(listOf(ballet), "Pink Floyd", "Pulse", 1994))
        // The closest year wins between two releases of the same show.
        assertEquals(1L, Match.pickMovie(listOf(late, pulse), "Pink Floyd", "Pulse", 1994)?.id)
    }

    @Test
    fun aFilmNamingTheBandMayComeOutYearsAfterTheShow() {
        val montreal = Match.Movie(4, "Queen: Rock Montreal & Live Aid", "2007-12-04", "/q.jpg", null, "Queen in Montreal, 1981")
        assertEquals(4L, Match.pickMovie(listOf(montreal), "Queen", "Rock Montreal", 1981)?.id)
        val slane = Match.Movie(5, "U2 Go Home: Live from Slane Castle, Ireland", "2003-11-17", "/u.jpg", null, "")
        assertEquals(5L, Match.pickMovie(listOf(slane), "U2", "Slane Castle", 2001)?.id)
        // The band only in the overview: still within a year, or nothing.
        val other = Match.Movie(6, "Rock Montreal", "2007-01-01", "/o.jpg", null, "A film with a Queen song")
        assertNull(Match.pickMovie(listOf(other), "Queen", "Rock Montreal", 1981))
    }

    @Test
    fun wikipediaArticleMustBeALiveRecordingOfThatBand() {
        val album = Match.Article("Live at Budokan (Dream Theater album)", "2004 live album by Dream Theater", "https://upload.wikimedia.org/a.jpg")
        val band = Match.Article("Dream Theater", "American progressive metal band", "https://upload.wikimedia.org/b.jpg")
        assertEquals(album, Match.pickArticle(listOf(band, album), "Dream Theater", "Budokan"))
        val studio = Match.Article("In Rainbows", "2007 studio album by Radiohead", "https://upload.wikimedia.org/c.jpg")
        val basement = Match.Article("In Rainbows – From the Basement", "2008 video by Radiohead", "https://upload.wikimedia.org/d.jpg")
        assertEquals(basement, Match.pickArticle(listOf(studio, basement), "Radiohead", "In Rainbows From the Basement"))
        assertNull(Match.pickArticle(listOf(studio), "Radiohead", "In Rainbows"))
        // Another band's live album with the same name.
        val gilmour = Match.Article("Live at Pompeii", "2017 live album by David Gilmour", "https://upload.wikimedia.org/e.jpg")
        assertNull(Match.pickArticle(listOf(gilmour), "Pink Floyd", "Live at Pompeii"))
        // No picture: nothing to show.
        assertNull(Match.pickArticle(listOf(album.copy(image = null)), "Dream Theater", "Budokan"))
    }

    @Test
    fun bandNameVariantsAsOnTheMac() {
        assertEquals(listOf("Heaven and Hell", "Heaven & Hell"), Match.bandNameVariants("Heaven and Hell"))
        assertEquals(listOf("Slash ft. Myles Kennedy", "Slash featuring Myles Kennedy"), Match.bandNameVariants("Slash ft. Myles Kennedy"))
    }

    @Test
    fun titlesLoseTheBandNameInFront() {
        assertEquals("40 Tours Around The Sun", Match.withoutArtist("Toto - 40 Tours Around The Sun", "Toto"))
        assertEquals("35th Anniversary Tour - Live in Poland", Match.withoutArtist("Toto: 35th Anniversary Tour - Live in Poland", "toto"))
        assertEquals("Totally Live", Match.withoutArtist("Totally Live", "Toto"))
        assertEquals("Toto", Match.withoutArtist("Toto", "Toto"))
        assertNull(Match.withoutArtist(null, "Toto"))
        // TMDb's own title keeps the band; it still matches the shortened show.
        val film = Match.Movie(9, "Toto - 40 Tours Around The Sun", "2019-02-07", "/t.jpg", null, "")
        assertEquals(9L, Match.pickMovie(listOf(film), "Toto", "40 Tours Around The Sun", 2019)?.id)
    }

    @Test
    fun aShorterTmdbTitleNamingTheBandStillMatches() {
        val inxs = Match.Movie(66099, "INXS: Live Baby Live", "1991-07-13", "/i.jpg", null, "")
        assertEquals(66099L, Match.pickMovie(listOf(inxs), "INXS", "Live Baby Live Wembley Stadium", 1991)?.id)
        val sting = Match.Movie(474949, "Sting: Live at the Olympia Paris", "2017-08-18", "/s.jpg", null, "")
        assertEquals(474949L, Match.pickMovie(listOf(sting), "Sting", "l'Olympia de Paris - 57th & 9th Tour", 2017)?.id)
        // Another of the band's films with words the show doesn't have: no.
        val other = Match.Movie(1, "INXS: Live at Wembley", "1991-07-13", "/w.jpg", null, "")
        assertEquals(1L, Match.pickMovie(listOf(other), "INXS", "Live Baby Live Wembley Stadium", 1991)?.id) // all of its words are in the name
        val germany = Match.Movie(2, "INXS: Live Germany 1984", "1984-01-01", "/g.jpg", null, "")
        assertNull(Match.pickMovie(listOf(germany), "INXS", "Live Baby Live Wembley Stadium", 1991))
        assertEquals("olympia", Match.keyWord("l'Olympia de Paris - 57th & 9th Tour"))
    }
}
