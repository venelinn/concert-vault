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
    suspend fun download(path: String, to: File): Boolean
}

/** The result of a sync: a new copy, nothing new, or why it failed (the previous copy stays). */
sealed interface SyncResult {
    data object Updated : SyncResult
    data object UpToDate : SyncResult
    data class Failed(val check: NasCheck) : SyncResult
}

private val json = Json { ignoreUnknownKeys = true }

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

    /** Fetches the manifest and downloads missing files (4 at a time). Never two at once. */
    suspend fun sync(client: SyncFiles): SyncResult = lock.withLock {
        val (text, check) = client.text("manifest.json")
        if (text == null) return SyncResult.Failed(check)
        val manifest = runCatching { json.decodeFromString<Manifest>(text) }.getOrNull() ?: return SyncResult.Failed(NasCheck.BadFormat)
        if (manifest.format != SNAPSHOT_FORMAT) return SyncResult.Failed(NasCheck.BadFormat)
        val have = manifest()
        if (have?.version == manifest.version && File(files, manifest.catalog).exists()) return SyncResult.UpToDate

        val ok = coroutineScope {
            val gate = Semaphore(4)
            manifest.files.map { f ->
                async(Dispatchers.IO) {
                    gate.withPermit {
                        val target = File(files, f.path)
                        if (!target.canonicalPath.startsWith(files.canonicalPath + File.separator)) return@withPermit false
                        (target.exists() && target.length() == f.size) || (client.download(f.path, target) && target.length() == f.size)
                    }
                }
            }.awaitAll().all { it }
        }
        if (!ok) return SyncResult.Failed(NasCheck.Failed)

        withContext(Dispatchers.IO) {
            dir.mkdirs()
            val tmp = File(dir, "manifest.json.tmp")
            tmp.writeText(text)
            tmp.renameTo(manifestFile)
            // Files neither the new nor the previous manifest uses (and leftovers from older layouts).
            val keep = (manifest.files.map { it.path } + (have?.files?.map { it.path } ?: emptyList())).toSet()
            files.walkBottomUp().filter { it.isFile }.forEach { f ->
                if (f.relativeTo(files).invariantSeparatorsPath !in keep) f.delete()
            }
            listOf("current", "staging", "old").forEach { File(dir, it).deleteRecursively() }
        }
        SyncResult.Updated
    }

    /** Forgets the copy (the last file server was removed). */
    suspend fun clear() = lock.withLock { withContext(Dispatchers.IO) { dir.deleteRecursively() } }
}
