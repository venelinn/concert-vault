package app.concertvault.tv.data.library

import android.content.ContentValues
import android.database.sqlite.SQLiteDatabase
import app.concertvault.tv.data.LibraryFolderRef
import app.concertvault.tv.data.library.scan.Candidate
import app.concertvault.tv.data.library.scan.Details
import app.concertvault.tv.data.library.scan.DirNode
import app.concertvault.tv.data.library.scan.FileEntry
import app.concertvault.tv.data.library.scan.FileKind
import app.concertvault.tv.data.library.scan.MediaTypes
import app.concertvault.tv.data.library.scan.Names
import app.concertvault.tv.data.library.scan.Nfo
import app.concertvault.tv.data.library.scan.ParseName
import app.concertvault.tv.data.library.scan.Recognize
import app.concertvault.tv.data.library.scan.Setlist
import java.io.File
import java.time.Instant
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

/** What the scan reads from a share: listings, small sidecars, artwork. Never a write. */
interface LibraryFiles {
    /** Entries directly in [path] of [share]; throws when the folder can't be read. */
    fun list(share: String, path: String): List<Entry>
    /** A small text file (an .nfo, a chapters file), or null. */
    fun text(share: String, path: String): String?
    /** Copies a file to [to]; false on failure. */
    fun download(share: String, path: String, to: File, size: Long): Boolean

    data class Entry(val name: String, val isDir: Boolean, val size: Long, val mtimeMs: Long)
}

@Serializable
data class StoredChapter(val start: Double, val title: String?)

/** Where a scan is: running, how many concerts so far, and any folder it couldn't read. */
data class ScanState(
    val running: Boolean = false,
    val found: Int = 0,
    val folder: String? = null,
    val unreachable: List<String> = emptyList(),
    /** Folders on a server that refused the login (FR-002: never retried; fix the login in Settings). */
    val refused: List<String> = emptyList(),
    val finishedAt: String? = null,
)

/**
 * The TV's own scan (spec 005 FR-006–FR-009, research S5): for each library folder, list it over SMB,
 * recognize concerts with the Mac's rules (the Kotlin port in `scan/`, kept in step by the shared golden
 * cases), read only sidecars (`.nfo`, `<video>.chapters.txt`) and copy local artwork, then write the
 * folder's concerts in one transaction. It never opens a video and never writes to a share.
 */
class LibraryScanner(
    private val db: LibraryDb,
    /** Where library artwork is kept: `<artDir>/art/<id>.<ext>`, served like snapshot files. */
    private val artDir: File,
    /** Between folders and concerts: suspends while a concert plays (FR-009). */
    private val pauseWhilePlaying: suspend () -> Unit = {},
    /** A concert moved or was renamed (FR-010): old id, new id, old file id → new. */
    private val onMoved: (from: String, to: String, files: Map<String, String>) -> Unit = { _, _, _ -> },
) {
    private val json = Json { ignoreUnknownKeys = true }
    private val lock = Mutex()
    private val _state = MutableStateFlow(ScanState())
    val state: StateFlow<ScanState> = _state.asStateFlow()

    /** Scans every folder; [onFolderDone] runs after each, so Home shows concerts as they are found. */
    suspend fun scan(
        folders: List<LibraryFolderRef>,
        files: (share: String) -> LibraryFiles?,
        onFolderDone: suspend () -> Unit = {},
        /** The concerts of removed folders, deleted at the scan's start: their viewing data goes too. */
        onRemoved: suspend (Set<String>) -> Unit = {},
    ) = lock.withLock {
        withContext(Dispatchers.IO) {
            val unreachable = mutableListOf<String>()
            val refused = mutableListOf<String>()
            val refusedShares = mutableSetOf<String>()
            var found = 0
            _state.value = ScanState(running = true)
            // Removed folders first, with their concerts (spec 005 edge case), so they vanish even when
            // no folder is left or the server is unreachable.
            val removed = LibraryCleanup.removeFolders(db, folders.map { it.id }.toSet())
            if (removed.isNotEmpty()) onRemoved(removed)
            for (folder in folders) {
                pauseWhilePlaying()
                _state.value = _state.value.copy(folder = "${folder.share}/${folder.path}".trimEnd('/'))
                val label = "${folder.share}/${folder.path}".trimEnd('/')
                // A refused login is never tried again in the same scan (DSM locks accounts that keep failing).
                if (folder.share in refusedShares) {
                    refused += label
                    markUnreachable(folder)
                    continue
                }
                val source = files(folder.share)
                var error: Throwable? = null
                val count = if (source == null) null else runCatching { scanFolder(folder, source) }
                    .onFailure { error = it; android.util.Log.w("LibraryScanner", "$label: ${it.javaClass.name}: ${it.message}") }
                    .getOrNull()
                if (count == null) {
                    if (error?.let(LibraryDiff::isLoginRefused) == true) {
                        refused += label
                        refusedShares += folder.share
                    } else {
                        unreachable += label
                    }
                    markUnreachable(folder)
                } else {
                    found += count
                }
                _state.value = _state.value.copy(found = found, unreachable = unreachable.toList(), refused = refused.toList())
                onFolderDone()
            }
            // Bands, artwork and image files nothing uses any more (removed folders, replaced art).
            runCatching { LibraryCleanup.pruneOrphans(db, artDir) }.onFailure { android.util.Log.w("LibraryScanner", "cleanup: ${it.message}") }
            _state.value = ScanState(running = false, found = found, unreachable = unreachable, refused = refused, finishedAt = Instant.now().toString())
        }
    }

    // ---- Listing

    private class Listing(val root: DirNode, val texts: Set<String>, val textSizes: Map<String, Long>, val textTimes: Map<String, Long>)

    /** The tree the Mac's folder walk would build (hidden, ignored and non-media entries left out). */
    private fun listTree(folder: LibraryFolderRef, files: LibraryFiles): Listing {
        val texts = mutableSetOf<String>()
        val textSizes = mutableMapOf<String, Long>()
        val textTimes = mutableMapOf<String, Long>()
        fun walk(relPath: String, name: String): DirNode {
            val path = listOf(folder.path.trim('/'), relPath).filter { it.isNotEmpty() }.joinToString("/")
            val entries = try {
                files.list(folder.share, path)
            } catch (e: Exception) {
                if (relPath.isEmpty()) throw e // the library folder itself: unreachable
                android.util.Log.w("LibraryScanner", "skipped $path: ${e.message}")
                emptyList()
            }
            val fileEntries = mutableListOf<FileEntry>()
            val dirs = mutableListOf<String>()
            for (e in entries) {
                if (e.name.startsWith(".")) continue
                val childRel = if (relPath.isEmpty()) e.name else "$relPath/${e.name}"
                if (e.isDir) {
                    if (!MediaTypes.isIgnoredFolder(e.name)) dirs += e.name
                } else {
                    if (e.name.endsWith(".chapters.txt", ignoreCase = true)) {
                        texts += childRel
                        textSizes[childRel] = e.size
                        textTimes[childRel] = e.mtimeMs
                    }
                    val kind = MediaTypes.classify(e.name)
                    if (kind == FileKind.Other || MediaTypes.isIgnoredFile(e.name)) continue
                    fileEntries += FileEntry(e.name, childRel, e.size, e.mtimeMs)
                }
            }
            return DirNode(
                name,
                relPath,
                fileEntries.sortedWith(compareBy(Recognize.nameOrder) { it.name }),
                dirs.sortedWith(Recognize.nameOrder).map { walk(if (relPath.isEmpty()) it else "$relPath/$it", it) },
            )
        }
        return Listing(walk("", folder.path.substringAfterLast('/')), texts, textSizes, textTimes)
    }

    // ---- One folder

    private data class Row(
        val id: String,
        val values: ContentValues,
        val files: List<ContentValues>,
        val art: List<ContentValues>,
    )

    private fun inShare(folder: LibraryFolderRef, relPath: String) =
        listOf(folder.path.trim('/'), relPath).filter { it.isNotEmpty() }.joinToString("/")

    /** Scans one library folder; the number of concerts, or throws when the folder can't be read. */
    private suspend fun scanFolder(folder: LibraryFolderRef, files: LibraryFiles): Int {
        val listing = listTree(folder, files)
        val now = Instant.now().toString()
        val home = folder.kind == LibraryFolderRef.KIND_HOME
        // What the last scan left for this folder: fingerprints, and each concert's videos (for moves).
        val known = db.readableDatabase.rawQuery("SELECT id, fingerprint FROM concert WHERE folder_id = ?", arrayOf(folder.id)).use { c ->
            buildMap { while (c.moveToNext()) put(c.getString(0), c.getString(1)) }
        }
        val candidates = Recognize.recognize(listing.root, eachFile = home)
        val rows = mutableListOf<Row>()
        val unchanged = mutableListOf<String>()
        for (c in candidates) {
            pauseWhilePlaying()
            val id = ConcertIds.concert(folder.share, inShare(folder, c.relPath))
            val fp = LibraryDiff.fingerprint(c, chapterFilesOf(c, listing), folder.kind)
            // Same files as last time: keep the row; don't read its sidecars or fetch its art again.
            if (known[id] == fp) unchanged += id else rows += candidateRow(folder, files, listing, c, now).also { it.values.put("fingerprint", fp) }
        }
        val keep = (rows.map { it.id } + unchanged).toSet()
        val vanished = known.keys - keep
        val moved = if (vanished.isEmpty()) emptyMap() else {
            val oldFiles = mainFiles(vanished)
            LibraryDiff.moves(
                vanished.map { LibraryDiff.Known(it, oldFiles[it].orEmpty().map { f -> f.location to f.size }) },
                rows.filter { it.id !in known }.map { r -> LibraryDiff.Found(r.id, r.files.filter { it.getAsString("role") == "main" }.map { it.getAsString("location") to it.getAsLong("size") }) },
            ).also { m ->
                // Carry viewing data before the old rows go: file ids map by file name and size.
                for ((to, from) in m) {
                    val newFiles = rows.first { it.id == to }.files.associate { (it.getAsString("location").substringAfterLast('/').lowercase() to it.getAsLong("size")) to it.getAsString("id") }
                    val fileMap = oldFiles[from].orEmpty().mapNotNull { f -> newFiles[f.location.substringAfterLast('/').lowercase() to f.size]?.let { f.id to it } }.toMap()
                    onMoved(from, to, fileMap)
                }
            }
        }
        if (moved.isNotEmpty()) android.util.Log.i("LibraryScanner", "${folder.share}/${folder.path}: ${moved.size} moved")
        // A moved concert keeps the day it was first added (it isn't new to the library).
        val addedBefore = moved.mapNotNull { (to, from) ->
            db.readableDatabase.rawQuery("SELECT added_at FROM concert WHERE id = ?", arrayOf(from)).use { c -> if (c.moveToFirst()) to to c.getString(0) else null }
        }.toMap()
        db.transaction { d ->
            upsertFolder(d, folder, reachable = true)
            vanished.forEach { d.delete("concert", "id = ?", arrayOf(it)) }
            // Unchanged concerts: seen again, and playable again if the folder was unreachable before.
            for (id in unchanged) d.update("concert", ContentValues().apply { put("seen_at", now); put("available", 1) }, "id = ?", arrayOf(id))
            for (row in rows) {
                row.art.forEach { d.insertWithOnConflict("library_art", null, it, SQLiteDatabase.CONFLICT_REPLACE) }
                val added = d.query("concert", arrayOf("added_at"), "id = ?", arrayOf(row.id), null, null, null).use { c -> if (c.moveToFirst()) c.getString(0) else null }
                row.values.put("added_at", added ?: addedBefore[row.id] ?: now)
                d.insertWithOnConflict("concert", null, row.values, SQLiteDatabase.CONFLICT_REPLACE)
                d.delete("media_file", "concert_id = ?", arrayOf(row.id))
                row.files.forEach { d.insert("media_file", null, it) }
            }
        }
        return rows.size + unchanged.size
    }

    private data class OldFile(val id: String, val location: String, val size: Long)

    /** The main video files of these concerts, as the last scan stored them. */
    private fun mainFiles(ids: Collection<String>): Map<String, List<OldFile>> {
        if (ids.isEmpty()) return emptyMap()
        val marks = ids.joinToString(",") { "?" }
        return db.readableDatabase.rawQuery(
            "SELECT concert_id, id, location, size FROM media_file WHERE role = 'main' AND concert_id IN ($marks)",
            ids.toTypedArray(),
        ).use { c -> buildList { while (c.moveToNext()) add(c.getString(0) to OldFile(c.getString(1), c.getString(2), c.getLong(3))) } }
            .groupBy({ it.first }, { it.second })
    }

    /** The `.chapters.txt` files beside a concert's videos (part of its fingerprint). */
    private fun chapterFilesOf(c: Candidate, listing: Listing): List<FileEntry> =
        c.mediaFiles.mapNotNull { f ->
            val path = f.relPath.replace(Regex("\\.[^./]+$"), "") + ".chapters.txt"
            listing.texts.firstOrNull { it.equals(path, ignoreCase = true) }?.let { FileEntry(it.substringAfterLast('/'), it, listing.textSizes[it] ?: 0, listing.textTimes[it] ?: 0) }
        }

    private fun candidateRow(folder: LibraryFolderRef, files: LibraryFiles, listing: Listing, c: Candidate, now: String): Row {
        val nfo = c.nfoFiles
            .sortedByDescending { it.name.equals("movie.nfo", ignoreCase = true) }
            .filter { it.size <= 512 * 1024 }
            .firstNotNullOfOrNull { f -> files.text(folder.share, inShare(folder, f.relPath))?.let(Nfo::parse) }
        val details = Details.resolve(c, Names.nameFor(c, home = folder.kind == LibraryFolderRef.KIND_HOME), nfo)
        val location = "${folder.share}/${inShare(folder, c.relPath)}"
        val id = ConcertIds.concert(folder.share, inShare(folder, c.relPath))

        fun fileRow(f: FileEntry, role: String): ContentValues = ContentValues().apply {
            put("id", ConcertIds.file(folder.share, inShare(folder, f.relPath)))
            put("concert_id", id)
            put("location", "${folder.share}/${inShare(folder, f.relPath)}")
            put("role", role)
            ParseName.discNumber(f.relPath.substringBeforeLast('/', ""))?.let { put("disc", it) }
            put("size", f.size)
            put("mtime", f.mtimeMs)
            if (MediaTypes.classify(f.name) == FileKind.Video) {
                val chaptersPath = f.relPath.replace(Regex("\\.[^./]+$"), "") + ".chapters.txt"
                val chapters = listing.texts.firstOrNull { it.equals(chaptersPath, ignoreCase = true) }
                    ?.let { files.text(folder.share, inShare(folder, it)) }
                    ?.let { Setlist.usableChapters(Setlist.parseOgmChapters(it)) }
                if (chapters != null) {
                    put("chapters", json.encodeToString(chapters.map { StoredChapter(it.start, it.title) }))
                    put("chapters_read_at", now)
                }
            }
        }

        // Artwork: the Mac's ranking (poster.jpg > folder > cover > front; fanart / backdrop; clearlogo).
        val art = mutableListOf<ContentValues>()
        fun copy(f: FileEntry?, kind: LibraryArt.Kind): String? {
            f ?: return null
            val source = "local:${folder.share}/${inShare(folder, f.relPath)}"
            val artId = ConcertIds.art(source, f.size, f.mtimeMs)
            // Kept at the size the TV shows it, as WebP (T027): the original is fetched, shrunk, then dropped.
            val target = File(artDir, "art/$artId.webp")
            if (!target.exists()) {
                val original = File(artDir, "art/$artId.download")
                val fetched = files.download(folder.share, inShare(folder, f.relPath), original, f.size)
                val shrunk = fetched && LibraryArt.shrink(original, target, kind)
                original.delete()
                if (!shrunk) return null
            }
            art += ContentValues().apply {
                put("id", artId)
                put("source", source)
                put("file_lg", "art/${target.name}")
            }
            return artId
        }
        val logos = c.imageFiles.filter { MediaTypes.isLogo(it.name) }
        val backdrops = c.imageFiles.filter { it !in logos && MediaTypes.backdropRank(it.name) != null }
        val posters = c.imageFiles.filter { it !in logos && it !in backdrops }
        val poster = copy(posters.minByOrNull { MediaTypes.posterRank(it.name) }, LibraryArt.Kind.Poster)
        val backdrop = copy(backdrops.minByOrNull { MediaTypes.backdropRank(it.name)!! }, LibraryArt.Kind.Backdrop)
        val logo = copy(logos.firstOrNull(), LibraryArt.Kind.Logo)

        val title = details.venue
        val venue = if (details.city != null) details.venue else null
        val values = ContentValues().apply {
            put("id", id)
            put("folder_id", folder.id)
            put("location", location)
            put("kind", c.kind)
            put("media_type", details.mediaType)
            put("content", folder.kind)
            put("artist", details.artist)
            put("title", title)
            put("date", details.date)
            details.date?.take(4)?.toIntOrNull()?.let { put("year", it) }
            put("venue", venue)
            put("city", details.city)
            put("plot", details.plot)
            put("tmdb_id", nfo?.tmdbId)
            put("source_artist", details.sourceArtist)
            put("source_title", details.sourceVenue)
            put("source_date", details.sourceDate)
            put("source_venue", details.sourceVenue)
            put("source_city", details.city?.let { "name" })
            put("resolution", details.resolution)
            put("poster", poster)
            put("backdrop", backdrop)
            put("logo", logo)
            put("seen_at", now)
            put("available", 1)
            put("search_text", ParseName.normalizeText(listOfNotNull(details.artist, title, venue, details.city, details.date).joinToString(" ")))
        }
        return Row(id, values, c.mediaFiles.map { fileRow(it, "main") } + c.extraFiles.map { fileRow(it, "extra") }, art)
    }

    // ---- Folder rows

    private fun upsertFolder(d: SQLiteDatabase, folder: LibraryFolderRef, reachable: Boolean) {
        d.insertWithOnConflict("library_folder", null, ContentValues().apply {
            put("id", folder.id)
            put("share", folder.share)
            put("path", folder.path)
            put("added_at", folder.addedAt)
            put("reachable", if (reachable) 1 else 0)
        }, SQLiteDatabase.CONFLICT_IGNORE)
        d.update("library_folder", ContentValues().apply { put("reachable", if (reachable) 1 else 0) }, "id = ?", arrayOf(folder.id))
    }

    /** An unreachable folder keeps its concerts, marked unavailable (FR-011). */
    private fun markUnreachable(folder: LibraryFolderRef) = db.transaction { d ->
        upsertFolder(d, folder, reachable = false)
        d.update("concert", ContentValues().apply { put("available", 0) }, "folder_id = ?", arrayOf(folder.id))
    }
}
