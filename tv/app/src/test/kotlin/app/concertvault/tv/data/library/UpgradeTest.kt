package app.concertvault.tv.data.library

import app.concertvault.tv.data.Playlist
import app.concertvault.tv.data.PlaylistItem
import app.concertvault.tv.data.nas.ConcertNas
import app.concertvault.tv.data.nas.NasCatalog
import app.concertvault.tv.data.nas.NasPlayableFile
import app.concertvault.tv.data.nas.ViewingLog
import java.io.File
import java.nio.file.Files
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** A Manager catalog meets the TV's own library (spec 005 US6, FR-019, FR-019a, T054). */
class UpgradeTest {
    private fun file(id: String, location: String?) = NasPlayableFile(id = id, container = "mkv", location = location)
    private fun concert(id: String, vararg files: NasPlayableFile, extras: List<NasPlayableFile> = emptyList(), poster: String? = null) =
        ConcertNas(id = id, artist = id, mediaType = "video", available = true, playlist = files.toList(), extras = extras, poster = poster)

    private val catalog = listOf(
        concert("cat-pulse", file("f1", "Concerts/Pink Floyd - Pulse (1994)/Pulse.mkv")),
        concert("cat-rio", file("f2", "Concerts/Rush - 2003 - Rush in Rio/disc1.mkv"), extras = listOf(file("x1", "Concerts/Rush - 2003 - Rush in Rio/Extras/doc.mkv"))),
        concert("cat-lone", file("f3", "Concerts/Lone.mp4")),
    )

    @Test
    fun scannedConcertsMapByFileThenByFolder() {
        val library = listOf(
            // Same file, other case and Unicode form.
            concert("lib-pulse", file("lf1", "concerts/pink floyd - pulse (1994)/Pulse.mkv")),
            // Only an extra matches.
            concert("lib-rio-extra", file("lf2", "Concerts/Rush - 2003 - Rush in Rio/Extras/doc.mkv")),
            // A file the catalog doesn't list, in a folder the catalog uses.
            concert("lib-pulse-folder", file("lf3", "Concerts/Pink Floyd - Pulse (1994)/Pulse.sample.mkv")),
            // A different lone file at the top of the share: never matched by "folder".
            concert("lib-other-lone", file("lf4", "Concerts/Other.mp4")),
            concert("lib-new", file("lf5", "Concerts/Queen - Rock Montreal 1981/q.mkv")),
        )
        val map = CatalogMerge.map(library, catalog)
        assertEquals("cat-pulse", map["lib-pulse"]?.catalogId)
        assertEquals(mapOf("lf1" to "f1"), map["lib-pulse"]?.fileIds)
        assertEquals("cat-rio", map["lib-rio-extra"]?.catalogId)
        assertEquals(mapOf("lf2" to "x1"), map["lib-rio-extra"]?.fileIds)
        assertEquals("cat-pulse", map["lib-pulse-folder"]?.catalogId)
        assertEquals(emptyMap<String, String>(), map["lib-pulse-folder"]?.fileIds)
        assertNull(map["lib-other-lone"])
        assertNull(map["lib-new"])
    }

    @Test
    fun mergeShowsEachConcertOnceCatalogFirst() {
        val library = NasCatalog(
            concerts = listOf(
                concert("lib-pulse", file("lf1", "Concerts/Pink Floyd - Pulse (1994)/Pulse.mkv"), poster = "art/a.webp"),
                concert("lib-new", file("lf5", "Concerts/Queen - Rock Montreal 1981/q.mkv"), poster = "art/b.webp"),
            ),
            playlists = listOf(Playlist(id = "home-lf", name = "Lea", updatedAt = "2026-12-30T00:00:00.000Z")),
            shelves = listOf(app.concertvault.tv.data.nas.NasShelf("recent", "From your folders", listOf("lib-new", "lib-pulse"))),
        )
        val merged = CatalogMerge.merge(NasCatalog(concerts = catalog), library) { "file:///lib/$it" }
        assertEquals(listOf("cat-pulse", "cat-rio", "cat-lone", "lib-new"), merged.concerts.map { it.id })
        assertEquals("file:///lib/art/b.webp", merged.concerts.last().poster)
        assertEquals(listOf("home-lf"), merged.playlists.map { it.id })
        // The library's row holds only what the catalog doesn't have.
        assertEquals(listOf("lib-recent" to listOf("lib-new")), merged.shelves.map { it.id to it.ids })
    }

    @Test
    fun carryOverRekeysStateUnderCatalogIdsWithFreshTimes() {
        val log = ViewingLog(File(Files.createTempDirectory("vl").toFile(), "viewing.json"))
        log.setInList("lib-pulse", true)
        log.setProgress("lib-pulse", "lf1", 600.0, 600.0, 3600.0, watched = false)
        log.setPlaylist(Playlist(id = "p1", name = "Mine", updatedAt = "2026-12-01T00:00:00.000Z", items = listOf(PlaylistItem("lib-pulse", fileId = "lf1"), PlaylistItem("lib-new"))))
        log.setInList("lib-new", true)
        val before = log.all().maxOf { it.at }
        for ((from, m) in CatalogMerge.map(listOf(concert("lib-pulse", file("lf1", "Concerts/Pink Floyd - Pulse (1994)/Pulse.mkv"))), catalog)) {
            log.carryOver(from, m.catalogId, m.fileIds)
        }
        assertEquals(true, log.listChange("cat-pulse")?.inList)
        assertEquals("f1", log.progressChange("cat-pulse")?.fileId)
        assertEquals(600.0, log.progressChange("cat-pulse")!!.position, 0.0)
        assertTrue(log.listChange("cat-pulse")!!.at >= before)
        // Unmapped concerts keep their lib- ids.
        assertEquals(true, log.listChange("lib-new")?.inList)
        val items = log.playlistChanges()["p1"]!!.items
        assertEquals(listOf("cat-pulse" to "f1", "lib-new" to null), items.map { it.concertId to it.fileId })
    }
}
