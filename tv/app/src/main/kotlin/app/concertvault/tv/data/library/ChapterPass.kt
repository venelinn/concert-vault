package app.concertvault.tv.data.library

import android.content.ContentValues
import app.concertvault.tv.data.library.scan.Setlist
import java.time.Instant
import kotlinx.serialization.json.Json

/**
 * The low-priority chapter pass (spec 005 Phase 10, T060): after scans and lookups, reads the chapters
 * stored inside the main videos that have none yet (`media_file.chapters_read_at` null), so setlists in
 * MKV/MP4 files show up. A `.chapters.txt` beside the video always wins (the scan already read it and set
 * `chapters_read_at`). Chapters are kept only when they name songs ([Setlist.usableChapters]); a file is
 * marked read either way, so it isn't opened again until it changes (a rescan rewrites its row). A file
 * that can't be opened now (server away) is left for the next pass.
 */
class ChapterPass(
    private val db: LibraryDb,
    /** Opens a file ("<share>/<path>") for reading at offsets, or null when its server isn't known. */
    private val open: (location: String) -> ChapterReader.Source?,
    /** Between files: suspends while a concert plays. */
    private val pauseWhilePlaying: suspend () -> Unit = {},
) {
    private val json = Json { encodeDefaults = false }

    private data class Pending(val id: String, val location: String)

    private fun pending(): List<Pending> = db.readableDatabase.rawQuery(
        """SELECT f.id, f.location FROM media_file f JOIN concert c ON c.id = f.concert_id
           WHERE ((f.role = 'main' AND f.chapters_read_at IS NULL) OR f.probed_at IS NULL)
             AND (lower(f.location) LIKE '%.mkv' OR lower(f.location) LIKE '%.webm' OR lower(f.location) LIKE '%.mp4'
                  OR lower(f.location) LIKE '%.m4v' OR lower(f.location) LIKE '%.mov')
           ORDER BY c.added_at DESC""",
        null,
    ).use { c -> buildList { while (c.moveToNext()) add(Pending(c.getString(0), c.getString(1))) } }

    /** Reads what's pending; [onFound] after each file that got a setlist (so Home and search refresh). Returns how many got one. */
    suspend fun run(onFound: suspend () -> Unit = {}): Int {
        var found = 0
        var failures = 0
        for (p in pending()) {
            pauseWhilePlaying()
            val source = try {
                open(p.location)
            } catch (e: Exception) {
                runCatching { android.util.Log.w("Chapters", "${p.location}: ${e.javaClass.simpleName}: ${e.message}") }
                null
            }
            if (source == null) {
                // No server for it right now, or it can't be opened: try again next time.
                if (++failures >= 3) return found
                continue
            }
            val probe = source.use { ChapterReader.probe(p.location, it) }
            val chapters = probe.chapters?.let { Setlist.usableChapters(it) }
            failures = 0
            val now = Instant.now().toString()
            db.transaction { d ->
                // Chapters only where none were read yet (a `.chapters.txt` beside the video always wins).
                d.update("media_file", ContentValues().apply {
                    if (chapters != null) put("chapters", json.encodeToString(chapters.map { StoredChapter(it.start, it.title) }))
                    put("chapters_read_at", now)
                }, "id = ? AND chapters_read_at IS NULL AND role = 'main'", arrayOf(p.id))
                // The sound and running time, for the "Dolby Digital 5.1" and "1h 40min" labels.
                d.update("media_file", ContentValues().apply {
                    put("audio_codec", probe.audioCodec)
                    if (probe.audioChannels != null) put("audio_channels", probe.audioChannels) else putNull("audio_channels")
                    if (probe.durationSeconds != null) put("duration", probe.durationSeconds) else putNull("duration")
                    put("probed_at", now)
                }, "id = ?", arrayOf(p.id))
            }
            if (chapters != null || probe.audioCodec != null || probe.durationSeconds != null) {
                if (chapters != null) found++
                onFound()
            }
        }
        return found
    }
}
