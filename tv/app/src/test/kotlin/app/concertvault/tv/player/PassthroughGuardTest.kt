package app.concertvault.tv.player

import androidx.media3.common.Format
import androidx.media3.common.MimeTypes
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PassthroughGuardTest {
    private fun audio(mime: String, rate: Int) = Format.Builder().setSampleMimeType(mime).setSampleRate(rate).build()

    @Test fun dtsAbove48kHzIsDecodedOnTheTv() {
        assertTrue(PassthroughGuard.blocked(audio(MimeTypes.AUDIO_DTS_HD, 96_000)))
        assertTrue(PassthroughGuard.blocked(audio(MimeTypes.AUDIO_DTS, 96_000)))
    }

    @Test fun ordinaryTracksStillPassThrough() {
        assertFalse(PassthroughGuard.blocked(audio(MimeTypes.AUDIO_DTS_HD, 48_000)))
        assertFalse(PassthroughGuard.blocked(audio(MimeTypes.AUDIO_TRUEHD, 96_000)))
        assertFalse(PassthroughGuard.blocked(audio(MimeTypes.AUDIO_AC3, 48_000)))
        assertFalse(PassthroughGuard.blocked(Format.Builder().setSampleMimeType(MimeTypes.AUDIO_DTS).build()))
    }
}
