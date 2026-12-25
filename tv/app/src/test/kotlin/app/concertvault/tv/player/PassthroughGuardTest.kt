package app.concertvault.tv.player

import androidx.media3.common.Format
import androidx.media3.common.MimeTypes
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.nio.ByteBuffer

class PassthroughGuardTest {
    private fun audio(mime: String, rate: Int) = Format.Builder().setSampleMimeType(mime).setSampleRate(rate).setChannelCount(6).build()

    @Test fun onlyDtsAbove48kHzIsCutToItsCore() {
        assertTrue(PassthroughGuard.isHighRateDts(audio(MimeTypes.AUDIO_DTS_HD, 96_000)))
        assertTrue(PassthroughGuard.isHighRateDts(audio(MimeTypes.AUDIO_DTS, 96_000)))
        assertFalse(PassthroughGuard.isHighRateDts(audio(MimeTypes.AUDIO_DTS_HD, 48_000)))
        assertFalse(PassthroughGuard.isHighRateDts(audio(MimeTypes.AUDIO_TRUEHD, 96_000)))
        assertFalse(PassthroughGuard.isHighRateDts(Format.Builder().setSampleMimeType(MimeTypes.AUDIO_DTS).build()))
        val core = PassthroughGuard.core(audio(MimeTypes.AUDIO_DTS_HD, 96_000))
        assertEquals(MimeTypes.AUDIO_DTS, core.sampleMimeType)
        assertEquals(48_000, core.sampleRate)
        assertEquals(6, core.channelCount)
    }

    /** A few frames of Depeche Mode "LiVE SPiRiTS" (DTS-HD MA 5.1, 96 kHz): core + extension each. */
    @Test fun keepsTheCoreFramesAndDropsTheExtensions() {
        val bytes = javaClass.classLoader!!.getResourceAsStream("dts-hd-ma-96k.dts")!!.readBytes()
        val out = PassthroughGuard.coreFrames(ByteBuffer.wrap(bytes))
        val core = ByteArray(out.remaining()).also { out.get(it) }
        assertTrue("core is smaller", core.isNotEmpty() && core.size < bytes.size)
        fun syncs(b: ByteArray, s: Int) = (0..b.size - 4).count { i ->
            ((b[i].toInt() and 0xFF) shl 24 or ((b[i + 1].toInt() and 0xFF) shl 16) or ((b[i + 2].toInt() and 0xFF) shl 8) or (b[i + 3].toInt() and 0xFF)) == s
        }
        val coreSync = 0x7FFE8001
        val extSync = 0x64582025
        assertTrue(syncs(bytes, extSync) > 0)
        assertEquals(0, syncs(core, extSync))
        assertEquals(syncs(bytes, coreSync), syncs(core, coreSync))
        assertEquals(coreSync, ByteBuffer.wrap(core).int)
    }
}
