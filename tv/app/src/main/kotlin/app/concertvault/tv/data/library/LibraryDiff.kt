package app.concertvault.tv.data.library

import app.concertvault.tv.data.library.scan.Candidate
import app.concertvault.tv.data.library.scan.FileEntry
import java.security.MessageDigest

/**
 * What changed between two scans of a library folder (spec 005 US3, FR-010). Pure, so the JVM tests run it.
 *
 * A rescan still lists every folder over SMB (servers don't reliably update a parent folder's time for
 * deep changes), but a concert whose files are the same as last time keeps its row as it is: its `.nfo`
 * and chapter files aren't read again and its artwork isn't fetched again.
 */
object LibraryDiff {
    /**
     * A concert's fingerprint: every file it is made of (videos, extras, images, `.nfo`, chapter files)
     * with size and modified time, plus the folder's kind (a kind change reads it again).
     */
    fun fingerprint(c: Candidate, chapterFiles: List<FileEntry>, kind: String): String {
        val parts = (c.mediaFiles + c.extraFiles + c.imageFiles + c.nfoFiles + chapterFiles)
            .map { "${it.relPath}|${it.size}|${it.mtimeMs}" }
            .sorted()
        val digest = MessageDigest.getInstance("SHA-256")
        // Bumped when what a scan stores changes (2: artwork shrunk to WebP), so every concert is read once more.
        digest.update("v2|".toByteArray())
        digest.update(kind.toByteArray())
        for (p in parts) digest.update(("\n" + p).toByteArray(Charsets.UTF_8))
        return digest.digest().take(12).joinToString("") { "%02x".format(it) }
    }

    /** A concert as the last scan left it: id and its main video files (name, size). */
    data class Known(val id: String, val files: List<Pair<String, Long>>)

    /** A concert this scan found. */
    data class Found(val id: String, val files: List<Pair<String, Long>>)

    /**
     * Concerts that moved or were renamed (FR-010 "recognisably the same"): a concert that vanished and
     * a new one with exactly the same video files (names and sizes). Only one-to-one matches count; two
     * copies of the same files match nothing, so viewing data never lands on the wrong concert.
     * Returns new id → old id.
     */
    fun moves(vanished: List<Known>, appeared: List<Found>): Map<String, String> {
        fun key(files: List<Pair<String, Long>>) =
            files.map { (name, size) -> name.substringAfterLast('/').lowercase() to size }.sortedWith(compareBy({ it.first }, { it.second }))
        val old = vanished.filter { it.files.isNotEmpty() }.groupBy { key(it.files) }
        val new = appeared.filter { it.files.isNotEmpty() }.groupBy { key(it.files) }
        return buildMap {
            for ((k, olds) in old) {
                val news = new[k] ?: continue
                if (olds.size == 1 && news.size == 1) put(news[0].id, olds[0].id)
            }
        }
    }

    /** Whether a scan failure was the server refusing the login (FR-002: never retried, said plainly). */
    fun isLoginRefused(error: Throwable): Boolean =
        generateSequence(error) { it.cause }.any { e ->
            val m = e.message.orEmpty()
            "STATUS_LOGON_FAILURE" in m || "STATUS_ACCOUNT_DISABLED" in m || "STATUS_PASSWORD_EXPIRED" in m ||
                "Login refused" in m || "No login for" in m
        }
}
