package app.concertvault.tv.player

import android.net.Uri
import android.util.Log
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.TransferListener
import kotlin.math.min

/**
 * Makes MKVs seekable whose header seek table only points to a second seek table at the end of the
 * file. mkvpropedit leaves that layout when it adds chapters and the header has no room (the
 * concert-chapters app's "Put chapters into the video"). Media3's MatroskaExtractor only follows a
 * header entry that points straight at the Cues, so it never finds them: the file plays as
 * unseekable and every song jump starts from 0:00.
 *
 * While reading, the one header entry is shown as pointing at the Cues. Its SeekID is 4 bytes either
 * way and its position field is already wide enough, so the swap fits in place. The Cues position
 * comes from the table at the end (one small extra read). The file itself is never changed.
 */
object MkvSeekFix {
    private const val EBML = 0x1A45DFA3L
    private const val SEGMENT = 0x18538067L
    private const val SEEK_HEAD = 0x114D9B74L
    private const val SEEK = 0x4DBBL
    private const val SEEK_ID = 0x53ABL
    private const val SEEK_POSITION = 0x53ACL
    private const val CUES = 0x1C53BB6BL
    private const val VOID = 0xECL
    private const val CRC32 = 0xBFL

    /** Bytes read from the start of the file to find the header seek table. */
    const val HEAD = 4096

    /** A header seek table whose only entry points to another seek table at [target] (segment-relative). */
    data class Redirect(val segmentStart: Long, val target: Long, val idAt: Int, val positionAt: Int, val positionWidth: Int)

    private class Element(val id: Long, val dataAt: Int, val size: Long) {
        val end: Long get() = dataAt + size
    }

    /** An EBML variable-length number at [at]: (value, length); IDs keep their marker bit. */
    private fun vint(b: ByteArray, at: Int, keepMarker: Boolean): Pair<Long, Int>? {
        if (at >= b.size) return null
        val first = b[at].toInt() and 0xFF
        if (first == 0) return null
        var length = 1
        var mask = 0x80
        while (first and mask == 0) {
            mask = mask shr 1
            length++
        }
        if (at + length > b.size) return null
        var value = (if (keepMarker) first else first and (mask - 1)).toLong()
        for (k in 1 until length) value = (value shl 8) or (b[at + k].toLong() and 0xFF)
        return value to length
    }

    private fun element(b: ByteArray, at: Int): Element? {
        val (id, idLength) = vint(b, at, keepMarker = true) ?: return null
        val (size, sizeLength) = vint(b, at + idLength, keepMarker = false) ?: return null
        return Element(id, at + idLength + sizeLength, size)
    }

    private fun uint(b: ByteArray, at: Int, width: Int): Long {
        var v = 0L
        for (k in 0 until width) v = (v shl 8) or (b[at + k].toLong() and 0xFF)
        return v
    }

    /** The children of the element whose data spans [from, to), as long as they fit in [b]. */
    private fun children(b: ByteArray, from: Int, to: Long): List<Element> {
        val list = ArrayList<Element>()
        var at = from
        while (at < to && at < b.size) {
            val e = element(b, at) ?: break
            if (e.end > b.size) break
            list.add(e)
            at = e.end.toInt()
        }
        return list
    }

    /** The redirecting header seek table in the first bytes of a file, or null when the layout is fine. */
    fun findRedirect(head: ByteArray): Redirect? {
        val ebml = element(head, 0)?.takeIf { it.id == EBML } ?: return null
        val segment = element(head, ebml.end.toInt())?.takeIf { it.id == SEGMENT } ?: return null
        var at = segment.dataAt
        while (true) {
            val e = element(head, at) ?: return null
            if (e.id == VOID || e.id == CRC32) {
                at = e.end.toInt()
                continue
            }
            if (e.id != SEEK_HEAD || e.end > head.size) return null
            val entries = children(head, e.dataAt, e.end).filter { it.id == SEEK }
            if (entries.size != 1) return null
            val fields = children(head, entries[0].dataAt, entries[0].end)
            val id = fields.firstOrNull { it.id == SEEK_ID && it.size == 4L } ?: return null
            val position = fields.firstOrNull { it.id == SEEK_POSITION && it.size in 1L..8L } ?: return null
            if (uint(head, id.dataAt, 4) != SEEK_HEAD) return null
            return Redirect(segment.dataAt.toLong(), uint(head, position.dataAt, position.size.toInt()), id.dataAt, position.dataAt, position.size.toInt())
        }
    }

    /** The Cues position (segment-relative) in a seek table that starts at the first byte of [table]. */
    fun cuesPosition(table: ByteArray): Long? {
        val head = element(table, 0)?.takeIf { it.id == SEEK_HEAD } ?: return null
        for (entry in children(table, head.dataAt, head.end).filter { it.id == SEEK }) {
            val fields = children(table, entry.dataAt, entry.end)
            val id = fields.firstOrNull { it.id == SEEK_ID } ?: continue
            val position = fields.firstOrNull { it.id == SEEK_POSITION && it.size in 1L..8L } ?: continue
            if (uint(table, id.dataAt, id.size.toInt()) == CUES) return uint(table, position.dataAt, position.size.toInt())
        }
        return null
    }

    /** Points the header entry at the Cues; false when the position doesn't fit the field. */
    fun patch(head: ByteArray, redirect: Redirect, cues: Long): Boolean {
        val width = redirect.positionWidth
        if (width < 8 && cues ushr (8 * width) != 0L) return false
        for (k in 0 until 4) head[redirect.idAt + k] = (CUES ushr (8 * (3 - k))).toByte()
        for (k in 0 until width) head[redirect.positionAt + k] = (cues ushr (8 * (width - 1 - k))).toByte()
        return true
    }

    /** Wraps every data source the player uses. */
    @OptIn(UnstableApi::class)
    class Factory(private val upstream: DataSource.Factory) : DataSource.Factory {
        override fun createDataSource(): DataSource = Source(upstream.createDataSource(), upstream)
    }

    @OptIn(UnstableApi::class)
    private class Source(private val upstream: DataSource, private val sideReads: DataSource.Factory) : DataSource {
        private var head: ByteArray? = null
        private var headLength = 0
        private var headRead = 0

        override fun addTransferListener(transferListener: TransferListener) = upstream.addTransferListener(transferListener)

        override fun open(dataSpec: DataSpec): Long {
            head = null
            val length = upstream.open(dataSpec)
            if (dataSpec.position != 0L) return length
            // Read the start of the file now so the header can be fixed before the player sees it. Any
            // file: Mac streams (media/<id>) have no extension; findRedirect checks the EBML signature.
            val buffer = ByteArray(HEAD)
            var filled = 0
            while (filled < HEAD) {
                val n = upstream.read(buffer, filled, HEAD - filled)
                if (n == C.RESULT_END_OF_INPUT) break
                filled += n
            }
            head = buffer
            headLength = filled
            headRead = 0
            try {
                fix(dataSpec.uri, buffer)
            } catch (e: Exception) {
                Log.w("MkvSeekFix", "couldn't check the seek table: ${e.javaClass.simpleName}: ${e.message}")
            }
            return length
        }

        private fun fix(uri: Uri, buffer: ByteArray) {
            val redirect = findRedirect(buffer) ?: return
            val side = sideReads.createDataSource()
            val table = ByteArray(1024)
            var filled = 0
            try {
                side.open(DataSpec.Builder().setUri(uri).setPosition(redirect.segmentStart + redirect.target).setLength(table.size.toLong()).build())
                while (filled < table.size) {
                    val n = side.read(table, filled, table.size - filled)
                    if (n == C.RESULT_END_OF_INPUT) break
                    filled += n
                }
            } finally {
                runCatching { side.close() }
            }
            val cues = cuesPosition(table.copyOf(filled)) ?: return
            if (patch(buffer, redirect, cues)) Log.i("MkvSeekFix", "header seek table points to the Cues at $cues (was a second table at ${redirect.target})")
        }

        override fun read(buffer: ByteArray, offset: Int, length: Int): Int {
            val h = head
            if (h != null && headRead < headLength) {
                val n = min(length, headLength - headRead)
                System.arraycopy(h, headRead, buffer, offset, n)
                headRead += n
                return n
            }
            return upstream.read(buffer, offset, length)
        }

        override fun getUri(): Uri? = upstream.uri

        override fun getResponseHeaders(): Map<String, List<String>> = upstream.responseHeaders

        override fun close() {
            head = null
            upstream.close()
        }
    }
}
