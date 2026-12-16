package app.concertvault.tv.data.nas

import app.concertvault.tv.data.NasCheck
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json

/** Where a sync reads the snapshot from (the sync folder's share). */
interface SyncFiles {
    suspend fun text(path: String): Pair<String?, NasCheck>
    /** [size]: the length the manifest gives, so a reader can stop there instead of asking past the end. */
    suspend fun download(path: String, to: File, size: Long? = null): Boolean
}

/** The result of a sync: a new copy, nothing new, or why it failed (the previous copy stays). */
sealed interface SyncResult {
    data object Updated : SyncResult
    data object UpToDate : SyncResult
    data class Failed(val check: NasCheck) : SyncResult
}

private val json = Json { ignoreUnknownKeys = true }

/**
 * Downloads at once. Most snapshot files are small song previews, so a sync waits on round trips, not
 * bandwidth: over the TV's Wi-Fi one round trip to the NAS took 80 ms (0.5 ms from a wired Mac), and
 * each file needs three. More at once hides that wait; 16 stays well within what an SMB server allows.
 */
private const val PARALLEL = 16

/**
 * The TV's read-only copy of the shared snapshot (spec 003 research N4, data-model.md "Local
 * snapshot"). Files never change under the same name, so they all live in one folder (`files/`) and
 * are reused across versions; a sync downloads only what's missing, then switches `manifest.json` in
 * one rename and deletes files no manifest needs. Nothing is copied (Android allows no hard links in
 * app storage), and a failed sync leaves the previous manifest, whose files are all still there.
 */
class SnapshotStore(private val dir: File) {
    private val files = File(dir, "files")
    private val manifestFile = File(dir, "manifest.json")
    private val lock = Mutex()

    fun file(path: String): File = File(files, path)

    fun manifest(): Manifest? = runCatching { json.decodeFromString<Manifest>(manifestFile.readText()) }.getOrNull()

    /** The current copy's catalog, or null before the first sync. */
    suspend fun catalog(): NasCatalog? = withContext(Dispatchers.IO) {
        val m = manifest() ?: return@withContext null
        runCatching { json.decodeFromString<NasCatalog>(File(files, m.catalog).readText()) }.getOrNull()
    }

    /**
     * Fetches the manifest, then the catalog file, and switches to the new copy at once ([onReady]: the
     * screens can show it). Artwork and song previews follow in the background, [PARALLEL] at a time; [onProgress]
     * gets (bytes on the TV, bytes of the whole copy). A copy with files still missing isn't "up to date",
     * so the next sync fetches the rest. Never two syncs at once.
     */
    suspend fun sync(
        client: SyncFiles,
        onReady: suspend () -> Unit = {},
        onProgress: (done: Long, total: Long) -> Unit = { _, _ -> },
    ): SyncResult = lock.withLock {
        val (text, check) = client.text("manifest.json")
        if (text == null) return SyncResult.Failed(check)
        val manifest = runCatching { json.decodeFromString<Manifest>(text) }.getOrNull() ?: return SyncResult.Failed(NasCheck.BadFormat)
        if (manifest.format != SNAPSHOT_FORMAT) return SyncResult.Failed(NasCheck.BadFormat)
        val have = manifest()
        fun present(f: SnapshotFile) = File(files, f.path).let { it.exists() && it.length() == f.size }
        val missing = withContext(Dispatchers.IO) { manifest.files.filterNot(::present) }
        if (have?.version == manifest.version && File(files, manifest.catalog).exists() && missing.isEmpty()) return SyncResult.UpToDate

        fun inside(target: File) = target.canonicalPath.startsWith(files.canonicalPath + File.separator)
        suspend fun fetch(f: SnapshotFile): Boolean = withContext(Dispatchers.IO) {
            val target = File(files, f.path)
            inside(target) && (present(f) || (client.download(f.path, target, f.size) && target.length() == f.size))
        }

        // 1. The catalog itself (about a megabyte): then the new copy can be shown.
        val catalogFile = manifest.files.firstOrNull { it.path == manifest.catalog }
        if (catalogFile != null && !fetch(catalogFile)) return SyncResult.Failed(NasCheck.Failed)
        withContext(Dispatchers.IO) {
            dir.mkdirs()
            val tmp = File(dir, "manifest.json.tmp")
            tmp.writeText(text)
            tmp.renameTo(manifestFile)
        }
        onReady()

        // 2. Artwork and previews, while the screens are already usable.
        val total = manifest.files.sumOf { it.size }
        val done = java.util.concurrent.atomic.AtomicLong(total - missing.sumOf { it.size })
        onProgress(done.get(), total)
        val ok = coroutineScope {
            val gate = Semaphore(PARALLEL)
            missing.filter { it.path != manifest.catalog }.map { f ->
                async(Dispatchers.IO) {
                    gate.withPermit {
                        val got = fetch(f)
                        onProgress(done.addAndGet(f.size), total)
                        got
                    }
                }
            }.awaitAll().all { it }
        }

        // 3. Files neither the new nor the previous manifest uses (and leftovers from older layouts).
        withContext(Dispatchers.IO) {
            val keep = (manifest.files.map { it.path } + (have?.files?.map { it.path } ?: emptyList())).toSet()
            files.walkBottomUp().filter { it.isFile }.forEach { f ->
                if (f.relativeTo(files).invariantSeparatorsPath !in keep) f.delete()
            }
            listOf("current", "staging", "old").forEach { File(dir, it).deleteRecursively() }
        }
        val fetched = missing.filter { it.path != manifest.catalog }
        android.util.Log.i("Sync", "fetched ${fetched.size} files, ${fetched.sumOf { it.size } / 1024} KB")
        if (!ok) android.util.Log.w("Sync", "some artwork or previews didn't arrive; the next sync fetches them")
        SyncResult.Updated
    }

    /** Forgets the copy (the last file server was removed). */
    suspend fun clear() = lock.withLock { withContext(Dispatchers.IO) { dir.deleteRecursively() } }
}
