package app.concertvault.tv.data.library

import app.concertvault.tv.data.library.scan.Chapter
import java.io.Closeable
import java.io.File
import java.io.RandomAccessFile
import java.nio.charset.Charset

/**
 * Chapters stored inside a video (spec 005 Phase 10, research "Embedded chapters"), read without ffprobe
 * and without downloading the file: only the bytes that hold them.
 *
 * - Matroska / WebM: the `SeekHead` points at `Chapters`; without one, the top-level elements are
 *   walked by their headers (a few small reads), never into the clusters.
 * - MP4 / M4V / MOV: Nero chapters (`moov/udta/chpl`, what ffmpeg and mp4v2 write), else a QuickTime
 *   chapter track (a text track another track's `tref/chap` points at), whose samples are read from `mdat`.
 *
 * Returns null when the file has no chapters or can't be read; [Setlist.usableChapters] then decides
 * whether they name songs (placeholder names like "Chapter 01" don't).
 */
object ChapterReader {
    /** Random access to a file: its size and the bytes at an offset (over SMB, one small request each). */
    interface Source : Closeable {
        val size: Long
        fun read(offset: Long, length: Int): ByteArray
    }

    class LocalSource(file: File) : Source {
        private val raf = RandomAccessFile(file, "r")
        override val size: Long = raf.length()
        override fun read(offset: Long, length: Int): ByteArray {
            val n = minOf(length.toLong(), size - offset).coerceAtLeast(0).toInt()
            val out = ByteArray(n)
            raf.seek(offset)
            raf.readFully(out)
            return out
        }
        override fun close() = raf.close()
    }

    /** Elements bigger than this are never read whole (a broken size can't make us download a video). */
    private const val MAX_READ = 4 shl 20

    fun read(name: String, source: Source): List<Chapter>? = probe(name, source).chapters

    /**
     * What a video's header says besides chapters: its main audio track as the Manager names it (ffprobe codec
     * names: "aac", "ac3", "dts"…) with its channels, and its running time, for the "DTS 5.1" and "1h 40min"
     * labels. Read from the same few header bytes as the chapters.
     */
    data class Probe(val chapters: List<Chapter>?, val audioCodec: String?, val audioChannels: Int?, val durationSeconds: Double?)

    fun probe(name: String, source: Source): Probe = runCatching {
        when (name.substringAfterLast('.', "").lowercase()) {
            "mkv", "webm", "mka" -> Matroska(source).probe()
            "mp4", "m4v", "mov" -> Mp4(source).probe()
            else -> null
        }
    }.getOrNull()?.let { it.copy(chapters = it.chapters?.takeIf { c -> c.isNotEmpty() }) } ?: Probe(null, null, null, null)

    /** Matroska codec ids → the ffprobe names the Manager stores. */
    private val MKV_AUDIO = mapOf(
        "A_AAC" to "aac", "A_AC3" to "ac3", "A_EAC3" to "eac3", "A_DTS" to "dts", "A_TRUEHD" to "truehd", "A_FLAC" to "flac",
        "A_MPEG/L3" to "mp3", "A_MPEG/L2" to "mp2", "A_OPUS" to "opus", "A_VORBIS" to "vorbis", "A_ALAC" to "alac",
        "A_PCM/INT/LIT" to "pcm_s16le", "A_PCM/INT/BIG" to "pcm_s16le",
    )

    /** MP4 sample entry types → ffprobe names. */
    private val MP4_AUDIO = mapOf(
        "mp4a" to "aac", "ac-3" to "ac3", "ec-3" to "eac3", "alac" to "alac", "Opus" to "opus", "fLaC" to "flac", ".mp3" to "mp3",
        "dtsc" to "dts", "dtsh" to "dts", "dtsl" to "dts", "dtse" to "dts", "mlpa" to "truehd", "lpcm" to "pcm_s16le", "sowt" to "pcm_s16le", "twos" to "pcm_s16le",
    )

    // ---- Matroska (EBML)

    private class Matroska(private val src: Source) {
        private class Header(val id: Long, val size: Long, val dataAt: Long)

        private fun vint(at: Long, keepMarker: Boolean): Pair<Long, Int>? {
            val first = src.read(at, 1).firstOrNull()?.toInt()?.and(0xFF) ?: return null
            if (first == 0) return null
            val len = Integer.numberOfLeadingZeros(first) - 23
            val bytes = if (len == 1) byteArrayOf(first.toByte()) else src.read(at, len)
            if (bytes.size < len) return null
            var v = (bytes[0].toLong() and 0xFF).let { if (keepMarker) it else it and ((1L shl (8 - len)) - 1) }
            for (i in 1 until len) v = (v shl 8) or (bytes[i].toLong() and 0xFF)
            // All ones in a size means "unknown" (a live or unfinished Segment).
            if (!keepMarker && v == (1L shl (7 * len)) - 1) v = -1
            return v to len
        }

        private fun header(at: Long): Header? {
            val (id, idLen) = vint(at, keepMarker = true) ?: return null
            val (size, sizeLen) = vint(at + idLen, keepMarker = false) ?: return null
            return Header(id, size, at + idLen + sizeLen)
        }

        /** Children of the element whose data is [data] (parsed from bytes already read). */
        private fun children(data: ByteArray): List<Pair<Long, ByteArray>> {
            val out = mutableListOf<Pair<Long, ByteArray>>()
            var p = 0
            fun v(keep: Boolean): Long? {
                if (p >= data.size) return null
                val first = data[p].toInt() and 0xFF
                if (first == 0) return null
                val len = Integer.numberOfLeadingZeros(first) - 23
                if (p + len > data.size) return null
                var x = (first.toLong()).let { if (keep) it else it and ((1L shl (8 - len)) - 1) }
                for (i in 1 until len) x = (x shl 8) or (data[p + i].toLong() and 0xFF)
                p += len
                return x
            }
            while (p < data.size) {
                val id = v(true) ?: break
                val size = v(false) ?: break
                if (size < 0 || p + size > data.size) break
                out += id to data.copyOfRange(p, p + size.toInt())
                p += size.toInt()
            }
            return out
        }

        private fun uint(b: ByteArray) = b.fold(0L) { acc, x -> (acc shl 8) or (x.toLong() and 0xFF) }

        private val CHAPTERS = 0x1043A770L
        private val TRACKS = 0x1654AE6BL
        private val INFO = 0x1549A966L

        /** Where the top-level Chapters, Tracks and Info elements start (SeekHead, or met before the first Cluster). */
        private fun topLevel(): Map<Long, Long>? {
            val ebml = header(0) ?: return null
            if (ebml.id != 0x1A45DFA3L) return null
            val segment = header(ebml.dataAt + ebml.size) ?: return null
            if (segment.id != 0x18538067L) return null
            val start = segment.dataAt
            val end = if (segment.size < 0) src.size else minOf(src.size, start + segment.size)
            val found = mutableMapOf<Long, Long>()
            val wanted = setOf(CHAPTERS, TRACKS, INFO)
            var at = start
            var steps = 0
            while (at < end && steps++ < 64) {
                val h = header(at) ?: break
                when (h.id) {
                    in wanted -> found.putIfAbsent(h.id, at)
                    0x114D9B74L -> if (h.size in 1..MAX_READ) {
                        for ((id, seek) in children(src.read(h.dataAt, h.size.toInt()))) if (id == 0x4DBBL) {
                            val fields = children(seek).toMap()
                            val target = fields[0x53ABL]?.let(::uint)
                            if (target in wanted) fields[0x53ACL]?.let { found.putIfAbsent(target!!, start + uint(it)) }
                        }
                    }
                    // The first Cluster: what the SeekHead didn't point to isn't coming.
                    0x1F43B675L -> break
                }
                if (found.keys.containsAll(wanted) || h.size < 0) break
                at = h.dataAt + h.size
            }
            return found
        }

        private fun element(at: Long?, id: Long): ByteArray? {
            val h = header(at ?: return null) ?: return null
            if (h.id != id || h.size !in 1..MAX_READ) return null
            return src.read(h.dataAt, h.size.toInt())
        }

        private fun float(b: ByteArray): Double? = when (b.size) {
            4 -> java.lang.Float.intBitsToFloat(uint(b).toInt()).toDouble()
            8 -> java.lang.Double.longBitsToDouble(uint(b))
            else -> null
        }

        fun probe(): Probe? {
            val top = topLevel() ?: return null
            val chapters = runCatching { chapters(top[CHAPTERS]) }.getOrNull()
            // The default audio track, else the first one.
            val audio = runCatching {
                element(top[TRACKS], TRACKS)?.let { tracks ->
                    val entries = children(tracks).filter { it.first == 0xAEL }.map { children(it.second) }
                        .filter { f -> f.firstOrNull { it.first == 0x83L }?.second?.let(::uint) == 2L }
                    val pick = entries.firstOrNull { f -> f.firstOrNull { it.first == 0x88L }?.second?.let(::uint) != 0L } ?: entries.firstOrNull()
                    pick?.let { f ->
                        val id = f.firstOrNull { it.first == 0x86L }?.second?.toString(Charsets.US_ASCII)?.trim('\u0000', ' ')
                        val codec = id?.let { MKV_AUDIO[it] ?: MKV_AUDIO.entries.firstOrNull { (k, _) -> it.startsWith(k) }?.value }
                        val channels = f.firstOrNull { it.first == 0xE1L }?.second?.let { a -> children(a).firstOrNull { it.first == 0x9FL }?.second?.let(::uint)?.toInt() }
                        codec to channels
                    }
                }
            }.getOrNull()
            val duration = runCatching {
                element(top[INFO], INFO)?.let { info ->
                    val f = children(info)
                    val scale = f.firstOrNull { it.first == 0x2AD7B1L }?.second?.let(::uint) ?: 1_000_000L
                    f.firstOrNull { it.first == 0x4489L }?.second?.let(::float)?.let { it * scale / 1e9 }
                }
            }.getOrNull()?.takeIf { it > 0 }
            return Probe(chapters, audio?.first, audio?.second, duration)
        }

        fun chapters(): List<Chapter>? = chapters(topLevel()?.get(CHAPTERS))

        private fun chapters(chaptersAt: Long?): List<Chapter>? {
            val c = header(chaptersAt ?: return null) ?: return null
            if (c.id != 0x1043A770L || c.size !in 1..MAX_READ) return null
            val edition = children(src.read(c.dataAt, c.size.toInt())).firstOrNull { it.first == 0x45B9L }?.second ?: return null
            return children(edition).filter { it.first == 0xB6L }.mapNotNull { (_, atom) ->
                val f = children(atom)
                if (f.firstOrNull { it.first == 0x98L }?.second?.let(::uint) == 1L) return@mapNotNull null // hidden
                val startNs = f.firstOrNull { it.first == 0x91L }?.second?.let(::uint) ?: return@mapNotNull null
                val endNs = f.firstOrNull { it.first == 0x92L }?.second?.let(::uint)
                val title = f.filter { it.first == 0x80L }.firstNotNullOfOrNull { (_, d) ->
                    children(d).firstOrNull { it.first == 0x85L }?.second?.toString(Charsets.UTF_8)?.trim()
                }
                Chapter(startNs / 1e9, endNs?.let { it / 1e9 }, title?.ifBlank { null })
            }.sortedBy { it.start }
        }
    }

    // ---- MP4 / QuickTime

    private class Mp4(private val src: Source) {
        private class Box(val type: String, val at: Long, val dataAt: Long, val end: Long)

        private fun boxes(from: Long, to: Long): List<Box> {
            val out = mutableListOf<Box>()
            var at = from
            while (at + 8 <= to && out.size < 512) {
                val h = src.read(at, 16)
                if (h.size < 8) break
                var size = u32(h, 0)
                val type = String(h, 4, 4, Charsets.ISO_8859_1)
                var dataAt = at + 8
                if (size == 1L) { size = u64(h, 8); dataAt = at + 16 }
                if (size == 0L) size = to - at
                if (size < 8) break
                out += Box(type, at, dataAt, minOf(to, at + size))
                at += size
            }
            return out
        }

        private fun data(b: Box): ByteArray? = (b.end - b.dataAt).takeIf { it in 0..MAX_READ }?.let { src.read(b.dataAt, it.toInt()) }

        private fun child(parent: Box, type: String) = boxes(parent.dataAt, parent.end).firstOrNull { it.type == type }

        fun probe(): Probe? {
            val moov = boxes(0, src.size).firstOrNull { it.type == "moov" } ?: return null
            val parts = boxes(moov.dataAt, moov.end)
            val chapters = runCatching { chapters(parts) }.getOrNull()
            val duration = runCatching {
                parts.firstOrNull { it.type == "mvhd" }?.let(::data)?.let { d ->
                    if (d[0].toInt() == 1) u64(d, 28).toDouble() / u32(d, 20) else u32(d, 16).toDouble() / u32(d, 12)
                }
            }.getOrNull()?.takeIf { it.isFinite() && it > 0 }
            // The first sound track's sample entry: its type is the codec, its channel count at a fixed place.
            val audio = runCatching {
                parts.filter { it.type == "trak" }.firstNotNullOfOrNull { t ->
                    val mdia = child(t, "mdia") ?: return@firstNotNullOfOrNull null
                    val handler = child(mdia, "hdlr")?.let(::data)?.takeIf { it.size >= 12 }?.let { String(it, 8, 4, Charsets.ISO_8859_1) }
                    if (handler != "soun") return@firstNotNullOfOrNull null
                    val stsd = child(mdia, "minf")?.let { child(it, "stbl") }?.let { child(it, "stsd") }?.let(::data) ?: return@firstNotNullOfOrNull null
                    if (stsd.size < 34) return@firstNotNullOfOrNull null
                    val type = String(stsd, 12, 4, Charsets.ISO_8859_1)
                    val stated = ((stsd[32].toInt() and 0xFF) shl 8) or (stsd[33].toInt() and 0xFF)
                    // Dolby audio in MP4 keeps "2" there; the real layout is in its dac3 / dec3 box.
                    val channels = dolbyChannels(stsd, "dac3", acmodBit = 10) ?: dolbyChannels(stsd, "dec3", acmodBit = 28) ?: stated
                    (MP4_AUDIO[type] ?: type.trim().lowercase()) to channels.takeIf { it in 1..16 }
                }
            }.getOrNull()
            return Probe(chapters, audio?.first, audio?.second, duration)
        }

        fun chapters(): List<Chapter>? {
            val moov = boxes(0, src.size).firstOrNull { it.type == "moov" } ?: return null
            return chapters(boxes(moov.dataAt, moov.end))
        }

        private fun chapters(parts: List<Box>): List<Chapter>? {
            parts.firstOrNull { it.type == "udta" }?.let { udta -> child(udta, "chpl")?.let { nero(it) } }?.takeIf { it.isNotEmpty() }?.let { return it }
            return quickTime(parts.filter { it.type == "trak" })
        }

        /** Nero chapters: version, flags, [v1: 4 reserved], count, then (start in 100 ns, title length, title). */
        private fun nero(chpl: Box): List<Chapter>? {
            val d = data(chpl) ?: return null
            if (d.size < 5) return null
            var p = if (d[0].toInt() == 1) 8 else 4
            val count = d.getOrNull(p++)?.toInt()?.and(0xFF) ?: return null
            val out = mutableListOf<Chapter>()
            repeat(count) {
                if (p + 9 > d.size) return@repeat
                val start = u64(d, p) / 1e7
                val len = d[p + 8].toInt() and 0xFF
                p += 9
                if (p + len > d.size) return@repeat
                out += Chapter(start, null, String(d, p, len, Charsets.UTF_8).trim().ifBlank { null })
                p += len
            }
            return out
        }

        /** The text track another track names as its chapters (`tref/chap`). */
        private fun quickTime(traks: List<Box>): List<Chapter>? {
            fun trackId(t: Box) = child(t, "tkhd")?.let(::data)?.let { d -> if (d[0].toInt() == 1) u32(d, 20) else u32(d, 12) }
            val wanted = traks.firstNotNullOfOrNull { t ->
                child(t, "tref")?.let { child(it, "chap") }?.let(::data)?.takeIf { it.size >= 4 }?.let { u32(it, 0) }
            } ?: return null
            val text = traks.firstOrNull { trackId(it) == wanted } ?: return null
            val mdia = child(text, "mdia") ?: return null
            val mdhd = child(mdia, "mdhd")?.let(::data) ?: return null
            val timescale = (if (mdhd[0].toInt() == 1) u32(mdhd, 20) else u32(mdhd, 12)).takeIf { it > 0 } ?: return null
            val stbl = child(mdia, "minf")?.let { child(it, "stbl") } ?: return null
            val tables = boxes(stbl.dataAt, stbl.end).associateBy { it.type }
            val stts = tables["stts"]?.let(::data) ?: return null
            val stsz = tables["stsz"]?.let(::data) ?: return null
            val stsc = tables["stsc"]?.let(::data) ?: return null
            val offsets = tables["stco"]?.let(::data)?.let { d -> (0 until u32(d, 4).toInt()).map { u32(d, 8 + it * 4) } }
                ?: tables["co64"]?.let(::data)?.let { d -> (0 until u32(d, 4).toInt()).map { u64(d, 8 + it * 8) } }
                ?: return null
            // Sample times.
            val times = mutableListOf<Long>()
            var t = 0L
            for (i in 0 until u32(stts, 4).toInt()) {
                val n = u32(stts, 8 + i * 8); val delta = u32(stts, 12 + i * 8)
                repeat(n.toInt().coerceAtMost(1000)) { times += t; t += delta }
            }
            // Sample sizes and where each sample sits (chunk offset + earlier samples in that chunk).
            val fixed = u32(stsz, 4)
            val count = u32(stsz, 8).toInt().coerceAtMost(1000)
            val sizes = (0 until count).map { if (fixed != 0L) fixed else u32(stsz, 12 + it * 4) }
            val runs = (0 until u32(stsc, 4).toInt()).map { Triple(u32(stsc, 8 + it * 12), u32(stsc, 12 + it * 12), 0) }
            val where = mutableListOf<Long>()
            var sample = 0
            for ((ci, chunkOffset) in offsets.withIndex()) {
                val perChunk = runs.lastOrNull { it.first <= ci + 1 }?.second ?: 1
                var off = chunkOffset
                repeat(perChunk.toInt()) { if (sample < sizes.size) { where += off; off += sizes[sample]; sample++ } }
            }
            return where.indices.mapNotNull { i ->
                val raw = src.read(where[i], sizes[i].toInt().coerceAtMost(1024))
                if (raw.size < 2) return@mapNotNull null
                val len = ((raw[0].toInt() and 0xFF) shl 8) or (raw[1].toInt() and 0xFF)
                val bytes = raw.copyOfRange(2, minOf(raw.size, 2 + len))
                val title = if (bytes.size >= 2 && bytes[0] == 0xFE.toByte() && bytes[1] == 0xFF.toByte()) String(bytes, Charset.forName("UTF-16")) else String(bytes, Charsets.UTF_8)
                Chapter((times.getOrNull(i) ?: 0L).toDouble() / timescale, null, title.trim().ifBlank { null })
            }
        }

        /** Channels from an AC-3 `dac3` or E-AC-3 `dec3` box: acmod (3 bits at [acmodBit]) plus the LFE bit after it. */
        private fun dolbyChannels(stsd: ByteArray, box: String, acmodBit: Int): Int? {
            val tag = box.toByteArray(Charsets.ISO_8859_1)
            val at = (0..stsd.size - 4).firstOrNull { i -> (0 until 4).all { stsd[i + it] == tag[it] } } ?: return null
            val payload = at + 4
            fun bit(n: Int): Int {
                val byte = stsd.getOrNull(payload + n / 8)?.toInt() ?: return 0
                return (byte shr (7 - n % 8)) and 1
            }
            if (payload + (acmodBit + 4) / 8 >= stsd.size) return null
            val acmod = (bit(acmodBit) shl 2) or (bit(acmodBit + 1) shl 1) or bit(acmodBit + 2)
            val lfe = bit(acmodBit + 3)
            return intArrayOf(2, 1, 2, 3, 3, 4, 4, 5)[acmod] + lfe
        }

        private fun u32(b: ByteArray, p: Int): Long =
            if (p + 4 > b.size) 0 else ((b[p].toLong() and 0xFF) shl 24) or ((b[p + 1].toLong() and 0xFF) shl 16) or ((b[p + 2].toLong() and 0xFF) shl 8) or (b[p + 3].toLong() and 0xFF)

        private fun u64(b: ByteArray, p: Int): Long = (u32(b, p) shl 32) or u32(b, p + 4)
    }
}
