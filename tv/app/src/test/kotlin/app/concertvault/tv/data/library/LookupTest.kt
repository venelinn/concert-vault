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
        assertTrue("github.com" !in LibraryHttp.userAgent("musicbrainz.org"))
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
        assertNull(Match.pickMovie(listOf(late), "Pink Floyd", "Pulse", 1994))
        assertNull(Match.pickMovie(listOf(ballet), "Pink Floyd", "Pulse", 1994))
    }

    @Test
    fun bandNameVariantsAsOnTheMac() {
        assertEquals(listOf("Heaven and Hell", "Heaven & Hell"), Match.bandNameVariants("Heaven and Hell"))
        assertEquals(listOf("Slash ft. Myles Kennedy", "Slash featuring Myles Kennedy"), Match.bandNameVariants("Slash ft. Myles Kennedy"))
    }
}
