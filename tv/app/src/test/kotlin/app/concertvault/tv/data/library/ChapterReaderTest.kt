package app.concertvault.tv.data.library

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Chapters inside videos (spec 005 Phase 10, T058): tiny ffmpeg-made files in test resources. */
class ChapterReaderTest {
    private fun res(name: String) = File(javaClass.classLoader!!.getResource("chapters/$name")!!.toURI())

    /** Counts the bytes read, to prove only small parts of the file are touched. */
    private class Counting(file: File) : ChapterReader.Source {
        private val inner = ChapterReader.LocalSource(file)
        var bytes = 0L
        override val size get() = inner.size
        override fun read(offset: Long, length: Int) = inner.read(offset, length).also { bytes += it.size }
        override fun close() = inner.close()
    }

    private val songs = listOf("Intro – Shine On", "Comfortably Numb", "Run Like Hell")

    private fun check(name: String) {
        Counting(res(name)).use { src ->
            val chapters = ChapterReader.read(name, src)!!
            assertEquals(songs, chapters.map { it.title })
            assertEquals(listOf(0.0, 2.0, 4.5), chapters.map { Math.round(it.start * 10) / 10.0 })
            assertTrue("$name read ${src.bytes} of ${src.size} bytes", src.bytes < src.size)
        }
    }

    @Test fun matroska() = check("songs.mkv")

    @Test fun mp4NeroChapters() = check("songs.mp4")

    @Test fun quickTimeChapterTrack() = check("songs-qt.mov")

    @Test
    fun otherFilesAndGarbageGiveNothing() {
        ChapterReader.LocalSource(res("songs.mkv")).use { assertNull(ChapterReader.read("songs.avi", it)) }
        val junk = File.createTempFile("junk", ".mkv").apply { writeBytes(ByteArray(4096) { (it * 31).toByte() }) }
        ChapterReader.LocalSource(junk).use { assertNull(ChapterReader.read("junk.mkv", it)) }
        val junkMp4 = File.createTempFile("junk", ".mp4").apply { writeBytes(ByteArray(64)) }
        ChapterReader.LocalSource(junkMp4).use { assertNull(ChapterReader.read("junk.mp4", it)) }
    }
}
