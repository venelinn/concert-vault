package app.concertvault.tv.data.library

import java.security.MessageDigest
import java.text.Normalizer

/**
 * Ids for the TV's own library index (spec 005 data-model.md, contracts/concertio-folder.md).
 * A concert's id comes from where it is on a share, never from the server, so two TVs on the same
 * shares (or one TV after a reset) compute the same id and find their restored My list and progress.
 */
object ConcertIds {
    /** `<share>/<path>`: NFC, lower case, `/`-separated, no leading or trailing `/`. */
    fun locationKey(share: String, path: String): String {
        val joined = (share.trim('/') + "/" + path.trim('/')).trim('/')
        return Normalizer.normalize(joined, Normalizer.Form.NFC).lowercase()
    }

    /** `lib-` + the first 16 hex of SHA-256 of the concert folder's (or lone file's) location key. */
    fun concert(share: String, path: String) = "lib-" + hash(locationKey(share, path))

    /** `library_folder.id`. */
    fun folder(share: String, path: String) = "lf-" + hash(locationKey(share, path))

    /** `media_file.id`. */
    fun file(share: String, path: String) = "mf-" + hash(locationKey(share, path))

    /** `library_art.id`: the source plus its size and modified time, so a changed image gets a new id. */
    fun art(source: String, size: Long, mtime: Long) = "art-" + hash("$source|$size|$mtime")

    private fun hash(text: String): String =
        MessageDigest.getInstance("SHA-256").digest(text.toByteArray(Charsets.UTF_8))
            .take(8).joinToString("") { "%02x".format(it) }
}
