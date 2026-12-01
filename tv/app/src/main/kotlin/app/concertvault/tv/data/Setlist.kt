package app.concertvault.tv.data

/** A song in a concert: a named chapter inside a file, or a whole file when there's one per song. */
data class Song(val number: Int, val title: String, val fileIndex: Int, val startSeconds: Double)

/** The concert's songs in playing order; empty when the files have no song names. */
fun songsOf(playlist: List<PlayableFile>): List<Song> {
    val out = mutableListOf<Song>()
    playlist.forEachIndexed { index, file ->
        when {
            file.chapters.isNotEmpty() -> file.chapters.forEach { out += Song(out.size + 1, it.title, index, it.start) }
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

/** A saved resume point, if its file is still in the playlist. */
fun ConcertDetail.resumeAt(): StartAt? = resume?.let { r ->
    playlist.indexOfFirst { it.id == r.fileId }.takeIf { it >= 0 }?.let { StartAt(it, r.positionSeconds) }
}

/** Seconds into the whole concert: earlier files' lengths plus [positionSeconds] in file [fileIndex]. */
fun playedAcross(playlist: List<PlayableFile>, fileIndex: Int, positionSeconds: Double): Double =
    playlist.take(fileIndex).sumOf { it.durationSeconds ?: 0.0 } + positionSeconds

/** The whole concert's length as the TV knows it. */
fun ConcertDetail.totalSeconds(): Double? =
    durationSeconds ?: playlist.mapNotNull { it.durationSeconds }.takeIf { it.size == playlist.size && it.isNotEmpty() }?.sum()

/**
 * Where to take a song's preview frame: a little into the song (its first seconds are often a
 * cut or black), but never past its end. Whole seconds, so the Mac's cache gets reused.
 */
fun previewSecond(songs: List<Song>, song: Song, files: List<PlayableFile>): Int {
    val next = songs.firstOrNull { it.fileIndex == song.fileIndex && it.startSeconds > song.startSeconds }
    val end = next?.startSeconds ?: files.getOrNull(song.fileIndex)?.durationSeconds ?: (song.startSeconds + 60)
    val into = ((end - song.startSeconds) / 3).coerceIn(0.0, 15.0)
    return (song.startSeconds + into).toInt().coerceAtLeast(0)
}
