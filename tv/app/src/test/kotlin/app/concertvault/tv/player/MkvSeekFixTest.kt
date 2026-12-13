package app.concertvault.tv.player

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class MkvSeekFixTest {
    private fun bytes(vararg v: Int) = v.map { it.toByte() }.toByteArray()

    /** A Seek entry: SeekID (4 bytes) and a 4-byte SeekPosition. */
    private fun seek(id: Int, position: Long) = bytes(0x4D, 0xBB, 0x8E) +
        bytes(0x53, 0xAB, 0x84) + bytes(id ushr 24, id ushr 16 and 0xFF, id ushr 8 and 0xFF, id and 0xFF) +
        bytes(0x53, 0xAC, 0x84) + bytes((position ushr 24).toInt(), (position ushr 16 and 0xFF).toInt(), (position ushr 8 and 0xFF).toInt(), (position and 0xFF).toInt())

    private fun seekHead(vararg entries: ByteArray): ByteArray {
        val body = entries.fold(ByteArray(0)) { a, b -> a + b }
        return bytes(0x11, 0x4D, 0x9B, 0x74, 0x80 or body.size) + body
    }

    private val ebml = bytes(0x1A, 0x45, 0xDF, 0xA3, 0x84, 0x42, 0x86, 0x81, 0x01)
    // Segment with an unknown size (all ones), as muxers write while streaming.
    private val segment = bytes(0x18, 0x53, 0x80, 0x67, 0x01, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF)
    private val void = bytes(0xEC, 0x82, 0x00, 0x00)

    private fun head(seekHead: ByteArray) = (ebml + segment + seekHead + void).copyOf(MkvSeekFix.HEAD)

    @Test fun findsTheRedirectAndPointsItAtTheCues() {
        val h = head(seekHead(seek(0x114D9B74, 3_277_759_160)))
        val redirect = MkvSeekFix.findRedirect(h)!!
        assertEquals((ebml.size + segment.size).toLong(), redirect.segmentStart)
        assertEquals(3_277_759_160, redirect.target)

        val table = seekHead(seek(0x1549A966, 4099), seek(0x1C53BB6B, 3_277_692_220), seek(0x1043A770, 69))
        assertEquals(3_277_692_220, MkvSeekFix.cuesPosition(table))

        assertTrue(MkvSeekFix.patch(h, redirect, 3_277_692_220))
        val fixed = head(seekHead(seek(0x1C53BB6B, 3_277_692_220)))
        assertArrayEquals(fixed, h)
        // Once fixed it is an ordinary header: nothing more to do.
        assertNull(MkvSeekFix.findRedirect(h))
    }

    @Test fun leavesOrdinaryHeadersAlone() {
        assertNull(MkvSeekFix.findRedirect(head(seekHead(seek(0x1549A966, 4099), seek(0x1C53BB6B, 9000)))))
        assertNull(MkvSeekFix.findRedirect(head(seekHead(seek(0x1C53BB6B, 9000)))))
        assertNull(MkvSeekFix.findRedirect(ByteArray(MkvSeekFix.HEAD) { 0x47 }))
    }

    @Test fun refusesAPositionThatDoesNotFit() {
        val h = head(seekHead(seek(0x114D9B74, 100)))
        val redirect = MkvSeekFix.findRedirect(h)!!
        assertFalse(MkvSeekFix.patch(h.copyOf(), redirect, 1L shl 33))
    }
}
