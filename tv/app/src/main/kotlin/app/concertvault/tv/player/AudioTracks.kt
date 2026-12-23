package app.concertvault.tv.player

import android.content.Context
import android.util.Pair
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.Format
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.RendererCapabilities
import androidx.media3.exoplayer.audio.AudioCapabilities
import androidx.media3.exoplayer.trackselection.DefaultTrackSelector
import androidx.media3.exoplayer.trackselection.ExoTrackSelection
import androidx.media3.exoplayer.trackselection.MappingTrackSelector.MappedTrackInfo
import java.util.Locale

/** Which audio track plays when a file has several (Settings → Playback). */
enum class AudioTrackPref {
    /** The most channels the sound system can play (5.1 over stereo), then the best quality. */
    Best,
    /** A stereo track when there is one: often its own mix, better than 5.1 folded onto TV speakers. */
    Stereo,
    /** Whatever the file marks as its default track. */
    FileDefault,
}

/** One audio track as the chooser sees it. */
data class AudioCandidate(
    val channels: Int,
    val bitrate: Int,
    val isDefault: Boolean,
    val isCommentary: Boolean,
    /** What identifies "the same track" across a concert's files: language, channels, codec, name. */
    val signature: String,
)

object AudioChoice {
    /**
     * The index of the track to play among [tracks] (all playable), or null to leave it to the file.
     * A [remembered] choice for this concert wins; commentary is only picked when asked for.
     */
    fun pick(tracks: List<AudioCandidate>, pref: AudioTrackPref, surround: Boolean, remembered: String? = null): Int? {
        if (tracks.isEmpty()) return null
        remembered?.let { sig -> tracks.indexOfFirst { it.signature == sig }.takeIf { it >= 0 }?.let { return it } }
        if (pref == AudioTrackPref.FileDefault || tracks.size == 1) return null
        val music = tracks.indices.filter { !tracks[it].isCommentary }.ifEmpty { tracks.indices.toList() }
        val quality = compareBy<Int> { tracks[it].bitrate }.thenBy { if (tracks[it].isDefault) 1 else 0 }
        val stereoFirst = pref == AudioTrackPref.Stereo || !surround
        val stereo = music.filter { tracks[it].channels in 1..2 }
        return if (stereoFirst && stereo.isNotEmpty()) {
            stereo.maxWith(compareBy<Int> { tracks[it].channels }.then(quality))
        } else {
            music.maxWith(compareBy<Int> { tracks[it].channels }.then(quality))
        }
    }

    fun signature(format: Format): String =
        listOf(format.language.orEmpty(), format.channelCount.toString(), format.sampleMimeType.orEmpty(), format.label.orEmpty()).joinToString("|")

    fun isCommentary(format: Format): Boolean =
        format.roleFlags and C.ROLE_FLAG_COMMENTARY != 0 || format.label?.contains("comment", ignoreCase = true) == true

    fun candidate(format: Format) = AudioCandidate(
        channels = format.channelCount.takeIf { it > 0 } ?: 2,
        bitrate = maxOf(format.bitrate, format.averageBitrate, format.peakBitrate, 0),
        isDefault = format.selectionFlags and C.SELECTION_FLAG_DEFAULT != 0,
        isCommentary = isCommentary(format),
        signature = signature(format),
    )

    /** "5.1 · DTS-HD · English · Director's mix". */
    fun label(format: Format): String = listOfNotNull(
        channelsLabel(format.channelCount),
        codecLabel(format.sampleMimeType, format.codecs),
        format.language?.takeIf { it.isNotBlank() && it != C.LANGUAGE_UNDETERMINED && it != "und" }?.let { Locale.forLanguageTag(it).displayLanguage.ifBlank { it } },
        format.label?.takeIf { it.isNotBlank() },
    ).joinToString(" · ")

    fun channelsLabel(channels: Int): String? = when (channels) {
        Format.NO_VALUE, 0 -> null
        1 -> "Mono"
        2 -> "Stereo"
        3 -> "2.1"
        6 -> "5.1"
        7 -> "6.1"
        8 -> "7.1"
        else -> "$channels ch"
    }

    fun codecLabel(mime: String?, codecs: String? = null): String? = when (mime) {
        MimeTypes.AUDIO_AC3 -> "Dolby Digital"
        MimeTypes.AUDIO_E_AC3, MimeTypes.AUDIO_E_AC3_JOC -> if (mime == MimeTypes.AUDIO_E_AC3_JOC) "Dolby Atmos" else "Dolby Digital Plus"
        MimeTypes.AUDIO_TRUEHD -> "Dolby TrueHD"
        MimeTypes.AUDIO_DTS -> "DTS"
        MimeTypes.AUDIO_DTS_HD -> "DTS-HD"
        MimeTypes.AUDIO_DTS_EXPRESS -> "DTS Express"
        MimeTypes.AUDIO_DTS_X -> "DTS:X"
        MimeTypes.AUDIO_AAC -> "AAC"
        MimeTypes.AUDIO_FLAC -> "FLAC"
        MimeTypes.AUDIO_OPUS -> "Opus"
        MimeTypes.AUDIO_VORBIS -> "Vorbis"
        MimeTypes.AUDIO_MPEG, MimeTypes.AUDIO_MPEG_L2 -> "MP3"
        MimeTypes.AUDIO_RAW, "audio/x-pcm", "audio/pcm" -> "PCM"
        MimeTypes.AUDIO_ALAC -> "ALAC"
        null -> codecs
        else -> mime.substringAfter('/').uppercase()
    }
}

/** What the TV's audio output (HDMI: the TV, soundbar or receiver) says it can play. */
@OptIn(UnstableApi::class)
object AudioOutput {
    private val SURROUND = listOf(
        C.ENCODING_AC3 to "Dolby Digital", C.ENCODING_E_AC3 to "Dolby Digital Plus", C.ENCODING_DOLBY_TRUEHD to "Dolby TrueHD",
        C.ENCODING_DTS to "DTS", C.ENCODING_DTS_HD to "DTS-HD",
    )

    data class Info(val maxChannels: Int, val formats: List<String>) {
        val surround get() = maxChannels > 2 || formats.isNotEmpty()
    }

    fun info(context: Context): Info {
        val caps = runCatching { AudioCapabilities.getCapabilities(context) }.getOrNull() ?: return Info(2, emptyList())
        val formats = SURROUND.filter { caps.supportsEncoding(it.first) }.map { it.second }
        val pcm = caps.maxChannelCount
        // Passthrough formats carry 5.1 even when the PCM channel count says 2.
        return Info(if (formats.isNotEmpty()) maxOf(pcm, 6) else pcm, formats)
    }
}

/**
 * The default track selector, except for audio: picks the track by [pref] (and a remembered choice for
 * the concert) among the tracks some renderer can play, instead of trusting the file's default flag.
 * Done at selection time, before playback, so nothing switches mid-stream.
 */
@OptIn(UnstableApi::class)
class PreferringTrackSelector(context: Context, var pref: AudioTrackPref, var surround: Boolean) : DefaultTrackSelector(context) {
    /** The concert's chosen track ([AudioChoice.signature]), or null for automatic. */
    @Volatile var remembered: String? = null

    /** Which subtitles to show (spec 014); with text tracks disabled none are selected anyway. */
    @Volatile var subtitles: SubtitleWant = SubtitleWant.Off

    override fun selectTextTrack(
        mappedTrackInfo: MappedTrackInfo,
        rendererFormatSupports: Array<Array<IntArray>>,
        params: Parameters,
        selectedAudioLanguage: String?,
    ): Pair<ExoTrackSelection.Definition, Int>? {
        val found = mutableListOf<Triple<Int, Int, Int>>()
        val formats = mutableListOf<Format>()
        for (r in 0 until mappedTrackInfo.rendererCount) {
            if (mappedTrackInfo.getRendererType(r) != C.TRACK_TYPE_TEXT) continue
            val groups = mappedTrackInfo.getTrackGroups(r)
            for (g in 0 until groups.length) {
                val group = groups[g]
                for (t in 0 until group.length) {
                    if (RendererCapabilities.getFormatSupport(rendererFormatSupports[r][g][t]) != C.FORMAT_HANDLED) continue
                    found += Triple(r, g, t)
                    formats += group.getFormat(t)
                }
            }
        }
        // Chosen here, before playback, never by the file's default or forced flags: a text track that
        // isn't selected now can't safely be selected later in Media3 1.9.0 (the player is reloaded instead).
        val pick = SubtitleChoice.pick(formats.map(SubtitleChoice::candidate), subtitles) ?: return null
        val (r, g, t) = found[pick]
        return Pair(ExoTrackSelection.Definition(mappedTrackInfo.getTrackGroups(r)[g], t), r)
    }

    override fun selectAudioTrack(
        mappedTrackInfo: MappedTrackInfo,
        rendererFormatSupports: Array<Array<IntArray>>,
        rendererMixedMimeTypeAdaptationSupports: IntArray,
        params: Parameters,
    ): Pair<ExoTrackSelection.Definition, Int>? {
        val fallback = super.selectAudioTrack(mappedTrackInfo, rendererFormatSupports, rendererMixedMimeTypeAdaptationSupports, params)
        // (renderer, group, track) of every playable audio track, in renderer order (the preferred decoder first).
        val found = mutableListOf<Triple<Int, Int, Int>>()
        val formats = mutableListOf<Format>()
        for (r in 0 until mappedTrackInfo.rendererCount) {
            if (mappedTrackInfo.getRendererType(r) != C.TRACK_TYPE_AUDIO) continue
            val groups = mappedTrackInfo.getTrackGroups(r)
            for (g in 0 until groups.length) {
                val group = groups[g]
                for (t in 0 until group.length) {
                    if (RendererCapabilities.getFormatSupport(rendererFormatSupports[r][g][t]) != C.FORMAT_HANDLED) continue
                    val format = group.getFormat(t)
                    // The same track playable by two decoders: keep the first (preferred) one.
                    if (formats.any { it === format }) continue
                    found += Triple(r, g, t)
                    formats += format
                }
            }
        }
        val pick = AudioChoice.pick(formats.map(AudioChoice::candidate), pref, surround, remembered) ?: return fallback
        val (r, g, t) = found[pick]
        return Pair(ExoTrackSelection.Definition(mappedTrackInfo.getTrackGroups(r)[g], t), r)
    }
}
