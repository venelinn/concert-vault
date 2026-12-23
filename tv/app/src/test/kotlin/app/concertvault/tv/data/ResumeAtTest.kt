package app.concertvault.tv.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ResumeAtTest {
    private fun file(id: String, seconds: Double) = PlayableFile(id = id, url = "smb://x/$id", durationSeconds = seconds, container = "mkv")
    private val two = listOf(file("a", 1000.0), file("b", 2000.0))

    @Test fun `a known file resumes where it was`() {
        val c = ConcertDetail(id = "c", mediaType = "video", available = true, playlist = two, progress = Progress(1050.0, 3000.0, false), resume = Resume("b", 50.0))
        assertEquals(StartAt(1, 50.0), c.resumeAt())
    }

    @Test fun `a file with a new id resumes at the same spot in the concert`() {
        // Sting, Pantheon: 13:13 in, the Mac's file id gone after a rescan.
        val c = ConcertDetail(id = "c", mediaType = "video", available = true, playlist = listOf(file("new", 1768.0)), progress = Progress(793.0, 1768.0, false), resume = Resume("", 793.0))
        assertEquals(StartAt(0, 793.0), c.resumeAt())
        assertEquals(StartAt(1, 300.0), c.copy(playlist = two, progress = Progress(1300.0, 3000.0, false), resume = Resume("old", 300.0)).resumeAt())
    }

    @Test fun `no resume point means play from the start`() {
        assertNull(ConcertDetail(id = "c", mediaType = "video", available = true, playlist = two, progress = Progress(1300.0, 3000.0, false)).resumeAt())
        assertNull(ConcertDetail(id = "c", mediaType = "video", available = true, playlist = two, progress = Progress(1300.0, 3000.0, true), resume = Resume("old", 1.0)).resumeAt())
    }
}
