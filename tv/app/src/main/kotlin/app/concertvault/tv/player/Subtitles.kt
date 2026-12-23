package app.concertvault.tv.player

import android.graphics.Color as AndroidColor
import android.graphics.Typeface
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.Format
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi
import androidx.media3.ui.CaptionStyleCompat
import androidx.media3.ui.SubtitleView
import java.util.Locale

// Subtitles inside the video file (spec 014): on/off and a track in the player, the look in Settings.

/** Ready-made looks (Settings → Playback → Subtitles → Style). */
enum class SubtitleLook { Outline, Box, Yellow, Shadow }

/** Text size, as a share of the picture's height. */
enum class SubtitleSize(val fraction: Float) { Small(0.045f), Medium(0.0533f), Large(0.065f), ExtraLarge(0.08f) }

/** How far above the bottom of the picture, as a share of its height. Low sits in a film's black bar. */
enum class SubtitlePosition(val fraction: Float) { Low(0.03f), Standard(0.08f), High(0.16f) }

/** The languages offered as the preferred one (ISO 639-1), shown in alphabetical order by name. */
val SUBTITLE_LANGUAGES = listOf("bg", "de", "en", "es", "fr", "it", "nl", "pt", "ru")

data class SubtitleSettings(
    /** Documentaries and films start with subtitles in [language] when the file has them. */
    val defaultOn: Boolean = false,
    val language: String = "en",
    val look: SubtitleLook = SubtitleLook.Outline,
    val size: SubtitleSize = SubtitleSize.Medium,
    val position: SubtitlePosition = SubtitlePosition.Standard,
    val bold: Boolean = false,
)

/** One subtitle track as the chooser sees it. */
data class SubtitleCandidate(
    /** Normalised language ("en"), or null when the file doesn't say. */
    val language: String?,
    val forced: Boolean,
    /** For the deaf and hard of hearing: sounds described too. */
    val sdh: Boolean,
    /** What identifies "the same track" when the video plays again: language, name, format, forced. */
    val signature: String,
)

/** What the player is asked to show when a video opens. */
sealed interface SubtitleWant {
    data object Off : SubtitleWant
    /** A track chosen before; the [language] if that track isn't there any more. */
    data class Track(val signature: String, val language: String?) : SubtitleWant
    data class Language(val language: String) : SubtitleWant
}

object SubtitleChoice {
    /** Remembered per video for "Off" (a signature is never empty). */
    const val OFF = "off"

    /**
     * What to show when a video opens: a track chosen before for it, else (documentaries and films only,
     * with "On by default") the preferred language, else nothing.
     */
    fun want(remembered: String?, film: Boolean, settings: SubtitleSettings): SubtitleWant = when {
        remembered == OFF -> SubtitleWant.Off
        remembered != null -> SubtitleWant.Track(remembered, settings.language)
        film && settings.defaultOn -> SubtitleWant.Language(settings.language)
        else -> SubtitleWant.Off
    }

    /** The index of the track to show among [tracks], or null for none. */
    fun pick(tracks: List<SubtitleCandidate>, want: SubtitleWant): Int? {
        if (tracks.isEmpty()) return null
        val language = when (want) {
            SubtitleWant.Off -> return null
            is SubtitleWant.Track -> {
                tracks.indexOfFirst { it.signature == want.signature }.takeIf { it >= 0 }?.let { return it }
                want.language ?: return null
            }
            is SubtitleWant.Language -> want.language
        }
        val same = tracks.indices.filter { tracks[it].language == language }
        // Full subtitles first; then for the hard of hearing; "forced" ones (only the foreign parts) last.
        same.minByOrNull { (if (tracks[it].forced) 2 else 0) + (if (tracks[it].sdh) 1 else 0) }?.let { return it }
        // A single track that doesn't say its language is most likely the film's own.
        return if (tracks.size == 1 && tracks[0].language == null) 0 else null
    }

    fun language(format: Format): String? =
        format.language?.takeIf { it.isNotBlank() && it != C.LANGUAGE_UNDETERMINED && it != "und" }?.let { Locale.forLanguageTag(it).language.ifBlank { it } }

    fun isForced(format: Format): Boolean =
        format.selectionFlags and C.SELECTION_FLAG_FORCED != 0 || format.label?.contains("forced", ignoreCase = true) == true

    fun isSdh(format: Format): Boolean =
        format.roleFlags and C.ROLE_FLAG_DESCRIBES_MUSIC_AND_SOUND != 0 ||
            format.label?.let { Regex("\\b(SDH|CC|HI)\\b").containsMatchIn(it) } == true

    /** The file's own format ("application/x-subrip"): subtitles parsed while reading keep it in `codecs`. */
    private fun originalMime(format: Format): String? =
        if (format.sampleMimeType == MimeTypes.APPLICATION_MEDIA3_CUES) format.codecs else format.sampleMimeType

    /** Blu-ray (PGS) and DVD (VobSub) subtitles are pictures: they keep their own look. */
    fun isPicture(format: Format): Boolean = when (originalMime(format)) {
        MimeTypes.APPLICATION_PGS, MimeTypes.APPLICATION_VOBSUB, MimeTypes.APPLICATION_DVBSUBS -> true
        else -> false
    }

    fun signature(format: Format): String =
        listOf(language(format).orEmpty(), format.label.orEmpty(), originalMime(format).orEmpty(), if (isForced(format)) "forced" else "").joinToString("|")

    fun candidate(format: Format) = SubtitleCandidate(language(format), isForced(format), isSdh(format), signature(format))

    /** "English · SDH", "English · Forced for foreign parts", or "Subtitles 2" when the file says nothing. */
    fun label(format: Format, number: Int): String {
        val name = language(format)?.let { Locale.forLanguageTag(it).displayLanguage.ifBlank { null } }
        val title = format.label?.takeIf { it.isNotBlank() && !it.equals(name, ignoreCase = true) }
        val forced = if (isForced(format) && title?.contains("forced", ignoreCase = true) != true) "Forced" else null
        return listOfNotNull(name, title, forced).joinToString(" · ").ifBlank { "Subtitles $number" }
    }
}

/** Bottom padding while the player's controls show (they take the lowest ~20% of the picture). */
private const val LIFTED_FRACTION = 0.24f

/** Draws subtitles in the chosen look. Picture subtitles (Blu-ray, DVD) keep theirs; only their position follows. */
@OptIn(UnstableApi::class)
fun SubtitleView.applyLook(settings: SubtitleSettings, typeface: Typeface?, lifted: Boolean = false) {
    val face = Typeface.create(typeface ?: Typeface.SANS_SERIF, if (settings.bold) Typeface.BOLD else Typeface.NORMAL)
    val clear = AndroidColor.TRANSPARENT
    val black = AndroidColor.BLACK
    val style = when (settings.look) {
        SubtitleLook.Outline -> CaptionStyleCompat(AndroidColor.WHITE, clear, clear, CaptionStyleCompat.EDGE_TYPE_OUTLINE, black, face)
        SubtitleLook.Box -> CaptionStyleCompat(AndroidColor.WHITE, AndroidColor.argb(190, 0, 0, 0), clear, CaptionStyleCompat.EDGE_TYPE_NONE, black, face)
        SubtitleLook.Yellow -> CaptionStyleCompat(AndroidColor.rgb(255, 221, 51), clear, clear, CaptionStyleCompat.EDGE_TYPE_OUTLINE, black, face)
        SubtitleLook.Shadow -> CaptionStyleCompat(AndroidColor.WHITE, clear, clear, CaptionStyleCompat.EDGE_TYPE_DROP_SHADOW, AndroidColor.argb(230, 0, 0, 0), face)
    }
    setStyle(style)
    setApplyEmbeddedStyles(false)
    setApplyEmbeddedFontSizes(false)
    setFractionalTextSize(settings.size.fraction)
    // Above the progress bar and buttons while the controls show, so they never cover each other.
    setBottomPaddingFraction(if (lifted) maxOf(settings.position.fraction, LIFTED_FRACTION) else settings.position.fraction)
}
