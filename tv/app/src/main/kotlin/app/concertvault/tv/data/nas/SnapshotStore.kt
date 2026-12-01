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
 * The TV's read-only copy of the NAS snapshot (spec 003 research N4, data-model.md "Local snapshot"):
 * `current/` is what the app reads; a sync fills `staging/` and switches in one rename, so a failed or
 * interrupted sync never leaves a half copy.
 */
class SnapshotStore(private val dir: File) {
    private val current = File(dir, "current")
    private val staging = File(dir, "staging")
    private val lock = Mutex()

    fun file(path: String): File = File(current, path)

    fun manifest(): Manifest? = runCatching { json.decodeFromString<Manifest>(File(current, "manifest.json").readText()) }.getOrNull()

    /** The current copy's catalog, or null before the first sync. */
    suspend fun catalog(): NasCatalog? = withContext(Dispatchers.IO) {
        val m = manifest() ?: return@withContext null
        runCatching { json.decodeFromString<NasCatalog>(File(current, m.catalog).readText()) }.getOrNull()
    }

    /** Fetches the NAS manifest and downloads what changed (4 files at a time). Never two at once. */
    suspend fun sync(client: SyncFiles): SyncResult = lock.withLock {
        val (text, check) = client.text("manifest.json")
        if (text == null) return SyncResult.Failed(check)
        val manifest = runCatching { json.decodeFromString<Manifest>(text) }.getOrNull() ?: return SyncResult.Failed(NasCheck.BadFormat)
        if (manifest.format != SNAPSHOT_FORMAT) return SyncResult.Failed(NasCheck.BadFormat)
        val have = manifest()
        if (have?.version == manifest.version && File(current, manifest.catalog).exists()) return SyncResult.UpToDate

        withContext(Dispatchers.IO) { staging.deleteRecursively(); staging.mkdirs() }
        val ok = coroutineScope {
            val gate = Semaphore(4)
            manifest.files.map { f ->
                async(Dispatchers.IO) {
                    gate.withPermit {
                        val target = File(staging, f.path)
                        if (!target.canonicalPath.startsWith(staging.canonicalPath + File.separator)) return@withPermit false
                        val old = File(current, f.path)
                        // Files never change under the same name: reuse what we have (a hard link: no
                        // second copy on the TV's storage), copying only if linking isn't possible.
                        if (old.length() == f.size && old.exists()) {
                            target.parentFile?.mkdirs()
                            runCatching { android.system.Os.link(old.path, target.path) }.isSuccess ||
                                runCatching { old.copyTo(target, overwrite = true) }.isSuccess
                        } else {
                            client.download(f.path, target) && target.length() == f.size
                        }
                    }
                }
            }.awaitAll().all { it }
        }
        if (!ok) return SyncResult.Failed(NasCheck.Failed)

        withContext(Dispatchers.IO) {
            File(staging, "manifest.json").writeText(text)
            val old = File(dir, "old")
            old.deleteRecursively()
            if (current.exists()) current.renameTo(old)
            staging.renameTo(current)
            old.deleteRecursively()
        }
        SyncResult.Updated
    }

    /** Forgets the copy (Remove in Connection settings). */
    suspend fun clear() = lock.withLock { withContext(Dispatchers.IO) { dir.deleteRecursively() } }
}
