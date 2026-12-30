package app.concertvault.tv.data.library.scan

// Port of src/lib/scan/media-types.ts (spec 005 research S2). Keep the two in step: a change on either
// side adds a case to tests/fixtures/scan-golden/cases.json first.

enum class FileKind { Audio, Video, Image, Nfo, Other }

object MediaTypes {
    val AUDIO_EXTENSIONS = setOf("flac", "mp3", "wav", "aac", "m4a", "ogg", "opus", "aiff", "aif", "ape", "wv", "shn")
    val VIDEO_EXTENSIONS = setOf("mkv", "mp4", "m4v", "avi", "vob", "mov", "ts", "m2ts", "webm")
    val IMAGE_EXTENSIONS = setOf("jpg", "jpeg", "png", "webp")

    /** Disc sub-folders merged into their parent concert (rule 3). */
    private val DISC_FOLDER_RE = Regex("^(?:(?:cd|disc|disk|dvd|set)\\s*[-_]?\\s*\\d+|video_ts|bdmv)$", RegexOption.IGNORE_CASE)

    /** Raw disc structures and sample folders: never catalogued (the playable copy is the .mkv beside them). */
    private val IGNORED_FOLDER_RE = Regex("^(?:bdmv|certificate|makemkv|video_ts|audio_ts|samples?)$", RegexOption.IGNORE_CASE)

    private val SAMPLE_STEM_RE = Regex("(?:^|[-_. ])sample$", RegexOption.IGNORE_CASE)
    private val TRAILER_STEM_RE = Regex("(?:^|[-_. ])trailer$", RegexOption.IGNORE_CASE)

    /** Node's `path.extname(name).slice(1)`: the text after the last dot, unless the name starts with it. */
    fun extensionOf(name: String): String {
        val base = name.substringAfterLast('/')
        val dot = base.lastIndexOf('.')
        return if (dot <= 0) "" else base.substring(dot + 1).lowercase()
    }

    /** Node's `path.parse(name).name`. */
    fun stemOf(name: String): String {
        val base = name.substringAfterLast('/')
        val dot = base.lastIndexOf('.')
        return if (dot <= 0) base else base.substring(0, dot)
    }

    fun classify(name: String): FileKind {
        val ext = extensionOf(name)
        return when {
            ext in AUDIO_EXTENSIONS -> FileKind.Audio
            ext in VIDEO_EXTENSIONS -> FileKind.Video
            ext in IMAGE_EXTENSIONS -> FileKind.Image
            ext == "nfo" -> FileKind.Nfo
            else -> FileKind.Other
        }
    }

    fun isMedia(name: String) = classify(name).let { it == FileKind.Audio || it == FileKind.Video }
    fun isDiscFolder(name: String) = DISC_FOLDER_RE.matches(name.trim())
    fun isIgnoredFolder(name: String) = IGNORED_FOLDER_RE.matches(name.trim())
    fun isTrailerFile(name: String) = TRAILER_STEM_RE.containsMatchIn(stemOf(name).trim())

    /** Raw DVD video (.vob) and sample clips. */
    fun isIgnoredFile(name: String) = extensionOf(name) == "vob" || SAMPLE_STEM_RE.containsMatchIn(stemOf(name).trim())

    /** Folder-image ranking for posters: lower wins. */
    fun posterRank(fileName: String): Int {
        val stem = stemOf(fileName).lowercase()
        return when {
            Regex("\\bposter\\b").containsMatchIn(stem) -> 0
            Regex("\\bfolder\\b").containsMatchIn(stem) -> 1
            Regex("\\bcover\\b").containsMatchIn(stem) -> 2
            Regex("\\bfront\\b").containsMatchIn(stem) -> 3
            else -> 10
        }
    }

    /** Folder-image ranking for backdrops: lower wins; null = not a named backdrop. */
    fun backdropRank(fileName: String): Int? {
        val stem = stemOf(fileName).lowercase()
        return when {
            Regex("\\bbackdrop\\b").containsMatchIn(stem) -> 0
            Regex("\\bfanart\\b").containsMatchIn(stem) -> 1
            Regex("\\bbackground\\b").containsMatchIn(stem) -> 2
            else -> null
        }
    }

    /** A logo image: `clearlogo.png`, `logo.png` or `<name>-clearlogo.png`. */
    fun isLogo(fileName: String) = Regex("(?:^|[-_. ])(?:clear)?logo$", RegexOption.IGNORE_CASE).containsMatchIn(stemOf(fileName))
}
