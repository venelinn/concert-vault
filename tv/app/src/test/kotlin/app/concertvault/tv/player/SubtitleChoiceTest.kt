package app.concertvault.tv.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class SubtitleChoiceTest {
    private fun track(language: String?, forced: Boolean = false, sdh: Boolean = false, sig: String = "$language|$forced|$sdh") =
        SubtitleCandidate(language, forced, sdh, sig)

    private val on = SubtitleSettings(defaultOn = true, language = "en")

    @Test fun `films start with subtitles only when on by default`() {
        assertEquals(SubtitleWant.Language("en"), SubtitleChoice.want(null, film = true, settings = on))
        assertEquals(SubtitleWant.Off, SubtitleChoice.want(null, film = true, settings = on.copy(defaultOn = false)))
    }

    @Test fun `concerts start without subtitles unless chosen before`() {
        assertEquals(SubtitleWant.Off, SubtitleChoice.want(null, film = false, settings = on))
        assertEquals(SubtitleWant.Track("en|x", "en"), SubtitleChoice.want("en|x", film = false, settings = on))
    }

    @Test fun `off chosen for a video wins over the default`() {
        assertEquals(SubtitleWant.Off, SubtitleChoice.want(SubtitleChoice.OFF, film = true, settings = on))
    }

    @Test fun `full subtitles before SDH, forced last`() {
        // This Is It: "forced for foreign parts" first, then English, then English SDH.
        val tracks = listOf(track("en", forced = true), track("en", sdh = true), track("en"), track("fr"))
        assertEquals(2, SubtitleChoice.pick(tracks, SubtitleWant.Language("en")))
        assertEquals(1, SubtitleChoice.pick(tracks.take(2), SubtitleWant.Language("en")))
        assertEquals(0, SubtitleChoice.pick(tracks.take(1), SubtitleWant.Language("en")))
    }

    @Test fun `no track in the language shows nothing`() {
        assertNull(SubtitleChoice.pick(listOf(track("es"), track("fr")), SubtitleWant.Language("en")))
    }

    @Test fun `a single track without a language counts as the film's own`() {
        assertEquals(0, SubtitleChoice.pick(listOf(track(null)), SubtitleWant.Language("en")))
        assertNull(SubtitleChoice.pick(listOf(track(null), track("fr")), SubtitleWant.Language("en")))
    }

    @Test fun `a remembered track wins, else its language`() {
        val tracks = listOf(track("en"), track("es"))
        assertEquals(1, SubtitleChoice.pick(tracks, SubtitleWant.Track("es|false|false", "en")))
        assertEquals(0, SubtitleChoice.pick(tracks, SubtitleWant.Track("gone", "en")))
        assertNull(SubtitleChoice.pick(tracks, SubtitleWant.Track("gone", null)))
    }

    @Test fun `off picks nothing`() {
        assertNull(SubtitleChoice.pick(listOf(track("en")), SubtitleWant.Off))
    }
}
