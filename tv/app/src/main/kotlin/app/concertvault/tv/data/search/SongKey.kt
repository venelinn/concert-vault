package app.concertvault.tv.data.search

import java.text.Normalizer

/**
 * Song key (spec 007 contracts/song-key.md): one normalised name per song, so performances of the same
 * song in different concerts group together. Same rules as the Mac's src/lib/history/song-key.ts;
 * both pass tests/fixtures/song-keys.json.
 */
object SongKey {
    /** "Chapter 01", "Епизод 02", "12", "00:03:59.439" (src/lib/setlist.ts GENERIC). */
    val GENERIC = Regex(
        "(?i)^(?:(?:chapter|chapitre|kapitel|capitulo|capítulo|capitolo|scene|track|episode|épisode|episodio|епизод|глава|part)?\\s*#?\\s*\\d{1,3}|\\d{1,2}:\\d{2}(?::\\d{2})?(?:[.,]\\d+)?)$"
    )

    private val SUFFIX_WORDS = setOf(
        "live", "intro", "outro", "acoustic", "unplugged", "edit", "version", "remix", "instrumental",
        "extended", "short", "radio", "album", "single",
    )

    private val NOT_SONGS = setOf(
        "intro", "outro", "encore", "interlude", "credits", "end credits", "opening", "applause", "break",
        "interview", "soundcheck", "tuning", "crowd",
    )

    private val MARKS = Regex("\\p{M}+")
    private val TRAILING_BRACKET = Regex("\\s*[(\\[]([^()\\[\\]]*)[)\\]]\\s*$")
    private val TRAILING_DASH = Regex("\\s+[-–—]\\s+([^-–—]+)$")
    private val NON_WORD = Regex("[^\\p{L}\\p{N}]+")
    private val QUOTES = Regex("['’\"“”`]")
    private val DIGITS = Regex("^\\d+$")

    private fun onlySuffixWords(part: String): Boolean {
        val words = part.split(NON_WORD).filter { it.isNotEmpty() }
        return words.isNotEmpty() && words.all { it in SUFFIX_WORDS || DIGITS.matches(it) }
    }

    /** Text normalised the way song keys and search tokens are: NFKD, no marks, lower case. */
    fun fold(text: String): String =
        MARKS.replace(Normalizer.normalize(text, Normalizer.Form.NFKD), "").lowercase()

    /** "Summer Of '69 (Live)" → "summer of 69"; null when the name is not a song ("Intro", "Chapter 03"). */
    fun of(title: String?): String? {
        val raw = title?.trim().orEmpty()
        if (raw.isEmpty() || GENERIC.matches(raw.lowercase())) return null
        var s = fold(raw).replace("&", " and ")
        while (true) {
            val m = TRAILING_BRACKET.find(s) ?: TRAILING_DASH.find(s) ?: break
            if (m.range.first == 0 || !onlySuffixWords(m.groupValues[1])) break
            s = s.substring(0, m.range.first)
        }
        s = NON_WORD.replace(QUOTES.replace(s, ""), " ").trim()
        return if (s.isEmpty() || s in NOT_SONGS) null else s
    }
}
