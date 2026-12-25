package app.concertvault.tv.player

import androidx.annotation.OptIn
import androidx.media3.common.Format
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.audio.AudioSink
import androidx.media3.exoplayer.audio.ForwardingAudioSink
import androidx.media3.extractor.DtsUtil
import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * DTS above 48 kHz (a 96 kHz DTS-HD MA Blu-ray track: Depeche Mode "LiVE SPiRiTS", Pink Floyd "Live at
 * Pompeii"…). Passed through whole, the Amlogic audio chip takes the stream but its clock stops at 0.4 s
 * and the picture waits at 0:00 for good, with no error. Decoded on the TV (FFmpeg), the lossless 96 kHz
 * extension is too heavy for one core and the sound chops. So these tracks pass through only their DTS
 * core (48 kHz 5.1, in every DTS-HD frame): the chip plays that like any DTS track, at no cost.
 * Where the chip takes no DTS at all, the track is refused and FFmpeg decodes it.
 */
@OptIn(UnstableApi::class)
class PassthroughGuard(sink: AudioSink) : ForwardingAudioSink(sink) {
    private var coreOnly = false
    private var lastIn: ByteBuffer? = null
    private var lastOut: ByteBuffer? = null

    override fun supportsFormat(format: Format) = getFormatSupport(format) != AudioSink.SINK_FORMAT_UNSUPPORTED

    override fun getFormatSupport(format: Format): Int {
        if (!isHighRateDts(format)) return super.getFormatSupport(format)
        // Only as the core, passed straight through; anything else (decoding the whole track) goes to FFmpeg.
        val core = super.getFormatSupport(core(format))
        return if (core == AudioSink.SINK_FORMAT_SUPPORTED_DIRECTLY) core else AudioSink.SINK_FORMAT_UNSUPPORTED
    }

    override fun configure(inputFormat: Format, specifiedBufferSize: Int, outputChannels: IntArray?) {
        coreOnly = isHighRateDts(inputFormat)
        forget()
        super.configure(if (coreOnly) core(inputFormat) else inputFormat, specifiedBufferSize, outputChannels)
    }

    override fun handleBuffer(buffer: ByteBuffer, presentationTimeUs: Long, encodedAccessUnitCount: Int): Boolean {
        if (!coreOnly) return super.handleBuffer(buffer, presentationTimeUs, encodedAccessUnitCount)
        // The sink may take a buffer over several calls and checks it gets the same one back each time.
        val out = if (buffer === lastIn) lastOut!! else coreFrames(buffer).also { lastIn = buffer; lastOut = it }
        val done = super.handleBuffer(out, presentationTimeUs, encodedAccessUnitCount)
        if (done) {
            buffer.position(buffer.limit())
            forget()
        }
        return done
    }

    override fun flush() {
        forget()
        super.flush()
    }

    override fun reset() {
        forget()
        super.reset()
    }

    private fun forget() {
        lastIn = null
        lastOut = null
    }

    companion object {
        private val DTS = setOf(MimeTypes.AUDIO_DTS, MimeTypes.AUDIO_DTS_HD, MimeTypes.AUDIO_DTS_EXPRESS, MimeTypes.AUDIO_DTS_X)

        /** A compressed DTS stream above 48 kHz, which this TV's chip can't play whole. */
        fun isHighRateDts(format: Format) = format.sampleMimeType in DTS && format.sampleRate != Format.NO_VALUE && format.sampleRate > 48_000

        /** The track as its DTS core: plain DTS, 48 kHz, the same channels. */
        fun core(format: Format): Format = format.buildUpon()
            .setSampleMimeType(MimeTypes.AUDIO_DTS)
            .setCodecs(null)
            .setSampleRate(48_000)
            .setAverageBitrate(Format.NO_VALUE)
            .setPeakBitrate(Format.NO_VALUE)
            .build()

        /** The core frames of one or more DTS-HD access units, without the extension substreams. */
        fun coreFrames(input: ByteBuffer): ByteBuffer {
            val src = input.duplicate().order(ByteOrder.BIG_ENDIAN)
            val out = ByteBuffer.allocateDirect(src.remaining()).order(ByteOrder.nativeOrder())
            var i = src.position()
            val end = src.limit()
            while (end - i >= 16) {
                val head = ByteArray(minOf(32, end - i)).also { for (k in it.indices) it[k] = src.get(i + k) }
                val size = when (DtsUtil.getFrameType(src.getInt(i))) {
                    DtsUtil.FRAME_TYPE_CORE -> DtsUtil.getDtsFrameSize(head).also { n ->
                        if (n in 1..(end - i)) for (k in 0 until n) out.put(src.get(i + k))
                    }
                    DtsUtil.FRAME_TYPE_EXTENSION_SUBSTREAM -> runCatching {
                        val headerSize = DtsUtil.parseDtsHdHeaderSize(head)
                        val header = ByteArray(minOf(headerSize, end - i)).also { for (k in it.indices) it[k] = src.get(i + k) }
                        DtsUtil.parseDtsHdHeader(header).frameSize
                    }.getOrDefault(-1)
                    else -> -1
                }
                if (size <= 0 || size > end - i) break
                i += size
            }
            out.flip()
            return out
        }
    }
}
