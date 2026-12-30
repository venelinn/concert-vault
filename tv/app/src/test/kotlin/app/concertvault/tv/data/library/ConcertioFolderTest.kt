package app.concertvault.tv.data.library

import app.concertvault.tv.data.nas.ViewingLog
import java.io.File
import java.nio.file.Files
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The Concertio folder without a Manager (spec 005 FR-005a, contracts/concertio-folder.md, T039). */
class ConcertioFolderTest {
    private val json = Json { encodeDefaults = false }
    private fun file(device: String, vararg changes: ViewingLog.Change) =
        json.encodeToString(ConcertioFolder.ViewingFile(1, device, device, changes.toList()))

    private fun list(id: String, at: String, inList: Boolean) = ViewingLog.Change(id, "list", at, inList = inList)
    private fun progress(id: String, at: String, pos: Double) = ViewingLog.Change(id, "progress", at, position = pos, played = pos)

    @Test
    fun othersAreMergedNewestWinsAndOwnFileIsLeftOut() {
        val files = mapOf(
            "tv-a.json" to file("tv-a", list("c1", "2026-12-01T10:00:00.000Z", true), progress("c1", "2026-12-01T10:00:00.000Z", 60.0)),
            "tv-b.json" to file("tv-b", list("c1", "2026-12-02T10:00:00.000Z", false), progress("c1", "2026-12-02T09:00:00.000Z", 300.0)),
            "me.json" to file("me", list("c9", "2026-12-03T10:00:00.000Z", true)),
            "broken.json" to "{not json",
        )
        val others = ConcertioFolder.othersChanges(files, ownDeviceId = "me")
        assertTrue(others.none { it.concertId == "c9" })
        val log = ViewingLog(File(Files.createTempDirectory("vl").toFile(), "viewing.json"))
        log.setOthers(others)
        assertEquals(false, log.listChange("c1")?.inList)
        assertEquals(300.0, log.progressChange("c1")!!.position, 0.0)
    }

    @Test
    fun thisTvsNewerChangeBeatsAnOlderOneFromAnotherTv() {
        val log = ViewingLog(File(Files.createTempDirectory("vl").toFile(), "viewing.json"))
        log.setOthers(listOf(list("c1", "2000-01-01T00:00:00.000Z", false)))
        log.setInList("c1", true)
        assertEquals(true, log.listChange("c1")?.inList)
        // Only this TV's own change is sent.
        val sent = ConcertioFolder.parse(log.payload("TV", compact = true))!!
        assertEquals(listOf("c1"), sent.changes.map { it.concertId })
    }

    @Test
    fun aResetTvGetsItsOldStateBackFromItsOldFile() {
        val old = file("old-id", list("c1", "2026-12-01T10:00:00.000Z", true), progress("c2", "2026-12-01T11:00:00.000Z", 1234.0))
        val fresh = ViewingLog(File(Files.createTempDirectory("vl").toFile(), "viewing.json"))
        fresh.setOthers(ConcertioFolder.othersChanges(mapOf("old-id.json" to old), fresh.deviceId))
        assertEquals(true, fresh.listChange("c1")?.inList)
        assertEquals(1234.0, fresh.progressChange("c2")!!.position, 0.0)
        assertNull(fresh.payload("TV", compact = true))
    }

    @Test
    fun compactionKeepsTheNewestPerConcertAndGroup() {
        val sessionA = app.concertvault.tv.data.history.Session(id = "s1", concertId = "c1", startedAt = "2026-12-01T09:00:00.000Z", endedAt = "2026-12-01T10:00:00.000Z", played = 3600.0, furthest = 3600.0)
        val changes = listOf(
            list("c1", "2026-12-01T01:00:00.000Z", true),
            list("c1", "2026-12-01T02:00:00.000Z", false),
            list("c1", "2026-12-01T03:00:00.000Z", true),
            progress("c1", "2026-12-01T04:00:00.000Z", 10.0),
            ViewingLog.Change("c1", "clear", "2026-12-01T05:00:00.000Z"),
            progress("c1", "2026-12-01T06:00:00.000Z", 20.0),
            ViewingLog.Change("c1", "review", "2026-12-01T07:00:00.000Z", review = true, reason = "sound"),
            ViewingLog.Change("c1", "review", "2026-12-01T08:00:00.000Z", review = true, reason = "chapters"),
            ViewingLog.Change("c1", "session", "2026-12-01T10:00:00.000Z", session = sessionA),
            ViewingLog.Change("c1", "session", "2026-12-01T10:00:00.000Z", session = sessionA),
        )
        val out = ConcertioFolder.compact(changes)
        assertEquals(listOf("2026-12-01T03:00:00.000Z"), out.filter { it.kind == "list" }.map { it.at })
        // Nothing of the progress row older than the newest clear.
        assertEquals(listOf("clear", "progress"), out.filter { it.kind in setOf("progress", "clear") }.map { it.kind })
        assertEquals(2, out.count { it.kind == "review" })
        assertEquals(1, out.count { it.kind == "session" })
    }

    @Test
    fun unknownKindsAndMismatchedFilesAreSkipped() {
        val files = mapOf(
            "tv-a.json" to file("tv-a", ViewingLog.Change("c1", "future-kind", "2026-12-01T00:00:00.000Z"), list("c2", "2026-12-01T00:00:00.000Z", true)),
            // A file claiming to be this TV, under another name, is not read.
            "copy.json" to file("me", list("c3", "2026-12-01T00:00:00.000Z", true)),
        )
        val others = ConcertioFolder.othersChanges(files, "me")
        assertEquals(listOf("c2"), others.map { it.concertId })
        assertFalse(others.any { it.kind == "future-kind" })
    }
}
