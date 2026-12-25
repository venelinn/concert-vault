package app.concertvault.tv.player

import androidx.annotation.OptIn
import androidx.media3.common.Format
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.audio.AudioSink
import androidx.media3.exoplayer.audio.ForwardingAudioSink

/**
 * Keeps DTS above 48 kHz (a 96 kHz DTS-HD MA Blu-ray track, e.g. Depeche Mode "LiVE SPiRiTS") from being
 * passed through: the Amlogic audio chip takes the stream, its clock stops at 0.4 s and the picture waits
 * at 0:00 for good, with no error. Refused here, the track is decoded on the TV (FFmpeg) and plays.
 */
@OptIn(UnstableApi::class)
class PassthroughGuard(sink: AudioSink) : ForwardingAudioSink(sink) {
    override fun supportsFormat(format: Format) = !blocked(format) && super.supportsFormat(format)

    override fun getFormatSupport(format: Format) =
        if (blocked(format)) AudioSink.SINK_FORMAT_UNSUPPORTED else super.getFormatSupport(format)

    companion object {
        private val DTS = setOf(MimeTypes.AUDIO_DTS, MimeTypes.AUDIO_DTS_HD, MimeTypes.AUDIO_DTS_EXPRESS, MimeTypes.AUDIO_DTS_X)

        /** A compressed DTS stream above 48 kHz, which this TV's chip can't play passed through. */
        fun blocked(format: Format) = format.sampleMimeType in DTS && format.sampleRate != Format.NO_VALUE && format.sampleRate > 48_000
    }
}
