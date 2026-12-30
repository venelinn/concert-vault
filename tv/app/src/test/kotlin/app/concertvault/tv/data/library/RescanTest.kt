package app.concertvault.tv.data.library

import app.concertvault.tv.data.library.scan.Candidate
import app.concertvault.tv.data.library.scan.FileEntry
import java.io.IOException
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Rescans (spec 005 US3, FR-010/011, research S3/S5): fingerprints, moved concerts, refused logins. */
class RescanTest {
    private fun f(path: String, size: Long = 100, mtime: Long = 1) = FileEntry(path.substringAfterLast('/'), path, size, mtime)
    private fun concert(vararg files: FileEntry, images: List<FileEntry> = emptyList()) =
        Candidate(files.first().relPath.substringBeforeLast('/'), "folder", "x", files.toList(), images, emptyList())

    @Test
    fun unchangedConcertKeepsItsFingerprint() {
        val a = concert(f("Show/a.mkv"), images = listOf(f("Show/poster.jpg")))
        val b = concert(f("Show/a.mkv"), images = listOf(f("Show/poster.jpg")))
        assertEquals(LibraryDiff.fingerprint(a, emptyList(), "concerts"), LibraryDiff.fingerprint(b, emptyList(), "concerts"))
    }

    @Test
    fun anyChangedFileChangesTheFingerprint() {
        val base = LibraryDiff.fingerprint(concert(f("Show/a.mkv")), emptyList(), "concerts")
        assertNotEquals(base, LibraryDiff.fingerprint(concert(f("Show/a.mkv", size = 101)), emptyList(), "concerts"))
        assertNotEquals(base, LibraryDiff.fingerprint(concert(f("Show/a.mkv", mtime = 2)), emptyList(), "concerts"))
        assertNotEquals(base, LibraryDiff.fingerprint(concert(f("Show/a.mkv"), images = listOf(f("Show/poster.jpg"))), emptyList(), "concerts"))
        // A new chapter file beside the video means the setlist must be read again.
        assertNotEquals(base, LibraryDiff.fingerprint(concert(f("Show/a.mkv")), listOf(f("Show/a.chapters.txt")), "concerts"))
        // So does a change of the folder's kind.
        assertNotEquals(base, LibraryDiff.fingerprint(concert(f("Show/a.mkv")), emptyList(), "home"))
    }

    @Test
    fun renamedFolderIsRecognisedByItsFiles() {
        val moved = LibraryDiff.moves(
            vanished = listOf(LibraryDiff.Known("lib-old", listOf("Old Name/Show.mkv" to 4000L))),
            appeared = listOf(LibraryDiff.Found("lib-new", listOf("New Name/Show.mkv" to 4000L))),
        )
        assertEquals(mapOf("lib-new" to "lib-old"), moved)
    }

    @Test
    fun differentSizeOrAmbiguousCopiesDontMatch() {
        assertTrue(
            LibraryDiff.moves(
                listOf(LibraryDiff.Known("lib-old", listOf("a/Show.mkv" to 4000L))),
                listOf(LibraryDiff.Found("lib-new", listOf("b/Show.mkv" to 4001L))),
            ).isEmpty(),
        )
        // Two copies of the same files appear: nobody can tell which one is the old concert.
        assertTrue(
            LibraryDiff.moves(
                listOf(LibraryDiff.Known("lib-old", listOf("a/Show.mkv" to 4000L))),
                listOf(LibraryDiff.Found("lib-1", listOf("b/Show.mkv" to 4000L)), LibraryDiff.Found("lib-2", listOf("c/Show.mkv" to 4000L))),
            ).isEmpty(),
        )
    }

    @Test
    fun multiDiscConcertMatchesWhateverTheOrder() {
        val moved = LibraryDiff.moves(
            listOf(LibraryDiff.Known("lib-old", listOf("x/Disc 1/a.mkv" to 1L, "x/Disc 2/b.mkv" to 2L))),
            listOf(LibraryDiff.Found("lib-new", listOf("y/Disc 2/b.mkv" to 2L, "y/Disc 1/a.mkv" to 1L))),
        )
        assertEquals(mapOf("lib-new" to "lib-old"), moved)
    }

    @Test
    fun refusedLoginIsToldApartFromAnUnreachableServer() {
        assertTrue(LibraryDiff.isLoginRefused(IOException("x", Exception("STATUS_LOGON_FAILURE (0xc000006d): Authentication failed"))))
        assertTrue(LibraryDiff.isLoginRefused(IOException("Login refused for tv@nas (server gave a guest session)")))
        assertFalse(LibraryDiff.isLoginRefused(java.net.ConnectException("Connection refused")))
    }
}
