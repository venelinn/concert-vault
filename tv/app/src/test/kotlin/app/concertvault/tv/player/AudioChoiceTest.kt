package app.concertvault.tv.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class AudioChoiceTest {
    private fun t(ch: Int, kbps: Int, default: Boolean = false, commentary: Boolean = false, sig: String = "$ch-$kbps") =
        AudioCandidate(ch, kbps * 1000, default, commentary, sig)

    // A typical concert Blu-ray: stereo PCM marked default, 5.1 DTS-HD, a 5.1 Dolby Digital and a commentary.
    private val disc = listOf(t(2, 1536, default = true), t(6, 3000), t(6, 640), t(2, 192, commentary = true, sig = "comm"))

    @Test
    fun bestPicksTheMostChannelsThenQualityWhenTheSystemPlaysSurround() {
        assertEquals(1, AudioChoice.pick(disc, AudioTrackPref.Best, surround = true))
    }

    @Test
    fun bestFallsBackToStereoOnAStereoSystem() {
        assertEquals(0, AudioChoice.pick(disc, AudioTrackPref.Best, surround = false))
        // No stereo track at all: the best surround one, mixed down by the TV.
        assertEquals(0, AudioChoice.pick(listOf(t(6, 3000), t(6, 640)), AudioTrackPref.Best, surround = false))
    }

    @Test
    fun stereoFirstIgnoresCommentary() {
        val tracks = listOf(t(6, 3000), t(2, 900, commentary = true, sig = "comm"), t(2, 320))
        assertEquals(2, AudioChoice.pick(tracks, AudioTrackPref.Stereo, surround = true))
    }

    @Test
    fun fileDefaultAndSingleTracksAreLeftAlone() {
        assertNull(AudioChoice.pick(disc, AudioTrackPref.FileDefault, surround = true))
        assertNull(AudioChoice.pick(listOf(t(2, 192)), AudioTrackPref.Best, surround = true))
    }

    @Test
    fun aRememberedChoiceWinsEvenCommentary() {
        assertEquals(3, AudioChoice.pick(disc, AudioTrackPref.Best, surround = true, remembered = "comm"))
        // Not in this file: the preference decides.
        assertEquals(1, AudioChoice.pick(disc, AudioTrackPref.Best, surround = true, remembered = "gone"))
    }

    @Test
    fun labels() {
        assertEquals("5.1", AudioChoice.channelsLabel(6))
        assertEquals("DTS-HD", AudioChoice.codecLabel("audio/vnd.dts.hd"))
        assertEquals("Dolby Digital", AudioChoice.codecLabel("audio/ac3"))
    }
}
