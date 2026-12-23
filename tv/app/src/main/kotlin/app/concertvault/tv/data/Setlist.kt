package app.concertvault.tv.data

/** A song in a concert: a named chapter inside a file, or a whole file when there's one per song. */
data class Song(val number: Int, val title: String, val fileIndex: Int, val startSeconds: Double)

/** A guest named at the end of a song's chapter: "Hands of Gold (feat. Alissa White-Gluz)". */
private val GUESTS = Regex("""\s*[(\[]\s*(?:feat(?:uring)?|fea|ft)\.?\s+([^)\]]+)[)\]]\s*$""", RegexOption.IGNORE_CASE)

/** The song's name without its guests, and the guests (null when none are named). */
fun Song.splitGuests(): Pair<String, String?> {
    val m = GUESTS.find(title) ?: return title to null
    val name = title.substring(0, m.range.first).trim()
    return if (name.isEmpty()) title to null else name to m.groupValues[1].trim()
}

/** How long [song] lasts: to the next song in the same file, else to the file's end (null if unknown). */
fun songLength(songs: List<Song>, song: Song, files: List<PlayableFile>): Double? {
    val next = songs.firstOrNull { it.fileIndex == song.fileIndex && it.startSeconds > song.startSeconds }
    val end = next?.startSeconds ?: files.getOrNull(song.fileIndex)?.durationSeconds ?: return null
    return (end - song.startSeconds).coerceAtLeast(0.0)
}

/** The concert's songs in playing order; empty when the files have no song names. */
/** The name of a chapter without one (a documentary's, spec 014); set from the app's strings at start. */
var unnamedChapter: (Int) -> String = { "Chapter $it" }

fun songsOf(playlist: List<PlayableFile>): List<Song> {
    val out = mutableListOf<Song>()
    playlist.forEachIndexed { index, file ->
        when {
            file.chapters.isNotEmpty() -> file.chapters.forEach { out += Song(out.size + 1, it.title.ifBlank { unnamedChapter(out.size + 1) }, index, it.start) }
            file.title != null -> out += Song(out.size + 1, file.title, index, 0.0)
        }
    }
    return out
}

/** The song playing at [positionSeconds] of file [fileIndex], or null before the first one. */
fun songAt(songs: List<Song>, fileIndex: Int, positionSeconds: Double): Song? =
    songs.lastOrNull { it.fileIndex < fileIndex || (it.fileIndex == fileIndex && it.startSeconds <= positionSeconds + 0.5) }

/** "1:02:05" / "4:07". */
fun clock(seconds: Double): String {
    val total = seconds.toLong().coerceAtLeast(0)
    val h = total / 3600
    val m = (total % 3600) / 60
    val s = total % 60
    return if (h > 0) "%d:%02d:%02d".format(h, m, s) else "%d:%02d".format(m, s)
}

/** Where playback starts: a file of the playlist and a position in it. */
data class StartAt(val fileIndex: Int, val seconds: Double)

fun Song.startAt() = StartAt(fileIndex, startSeconds)

/**
 * A saved resume point. When its file isn't in the playlist any more (the Mac gave the file a new id),
 * the same spot in the whole concert: how far [progress] says playback got.
 */
fun ConcertDetail.resumeAt(): StartAt? = resume?.let { r ->
    playlist.indexOfFirst { it.id == r.fileId }.takeIf { it >= 0 }?.let { return StartAt(it, r.positionSeconds) }
    val played = progress?.takeIf { !it.watched }?.playedSeconds ?: return null
    placeAcross(playlist, played)
}

/** The file and position [seconds] into the whole concert; the last file takes any overflow. */
fun placeAcross(playlist: List<PlayableFile>, seconds: Double): StartAt? {
    if (playlist.isEmpty()) return null
    var before = 0.0
    playlist.forEachIndexed { i, f ->
        val d = f.durationSeconds
        if (d == null || i == playlist.lastIndex || seconds < before + d) return StartAt(i, (seconds - before).coerceAtLeast(0.0))
        before += d
    }
    return null
}

/** Seconds into the whole concert: earlier files' lengths plus [positionSeconds] in file [fileIndex]. */
fun playedAcross(playlist: List<PlayableFile>, fileIndex: Int, positionSeconds: Double): Double =
    playlist.take(fileIndex).sumOf { it.durationSeconds ?: 0.0 } + positionSeconds

/** The whole concert's length as the TV knows it. */
fun ConcertDetail.totalSeconds(): Double? =
    durationSeconds ?: playlist.mapNotNull { it.durationSeconds }.takeIf { it.size == playlist.size && it.isNotEmpty() }?.sum()

