package app.concertvault.tv.data.library

import app.concertvault.tv.data.Playlist
import app.concertvault.tv.data.PlaylistItem
import app.concertvault.tv.data.nas.ViewingLog
import java.io.File
import java.nio.file.Files
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** A removed folder's concerts leave My list, progress and playlists (spec 005 edge case, T016). */
class RemoveFolderTest {
    @Test
    fun forgetDropsViewingDataOfRemovedConcertsOnly() {
        val file = File(Files.createTempDirectory("vl").toFile(), "viewing.json")
        val log = ViewingLog(file)
        log.setInList("lib-gone", true)
        log.setProgress("lib-gone", "f1", 100.0, 100.0, 3600.0, watched = false)
        log.setInList("lib-kept", true)
        log.setPlaylist(Playlist(id = "p1", name = "Mine", updatedAt = "2026-12-01T00:00:00.000Z", items = listOf(PlaylistItem("lib-gone"), PlaylistItem("lib-kept"))))
        log.forget(setOf("lib-gone"))
        assertNull(log.listChange("lib-gone"))
        assertNull(log.progressChange("lib-gone"))
        assertEquals(true, log.listChange("lib-kept")?.inList)
        assertEquals(listOf("lib-kept"), log.playlistChanges()["p1"]!!.items.map { it.concertId })
        // Kept on disk too.
        assertNull(ViewingLog(file).listChange("lib-gone"))
    }
}
