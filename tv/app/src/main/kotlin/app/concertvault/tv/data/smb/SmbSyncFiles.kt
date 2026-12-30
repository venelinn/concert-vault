package app.concertvault.tv.data.smb

import app.concertvault.tv.data.NasCheck
import app.concertvault.tv.data.nas.SyncFiles
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * The catalog folder on [host] (spec 003 contract "SMB usage"): [folder] is "<share>" or
 * "<share>/<path inside it>", chosen by the owner in Connection → Catalog folder.
 */
class SmbSyncFiles(private val shares: SmbShares, private val host: String, folder: String) : SyncFiles {
    private val share = folder.trim('/').substringBefore('/')
    private val prefix = folder.trim('/').substringAfter('/', "").let { if (it.isEmpty()) "" else "$it/" }

    override suspend fun text(path: String): Pair<String?, NasCheck> = withContext(Dispatchers.IO) { shares.readText(host, share, prefix + path) }

    override suspend fun download(path: String, to: File, size: Long?): Boolean = withContext(Dispatchers.IO) { shares.download(host, share, prefix + path, to, size) }

    /** The entries of a folder inside the catalog folder; empty when it's missing or can't be read. */
    suspend fun list(path: String): List<SmbShares.Entry> = withContext(Dispatchers.IO) {
        runCatching { shares.listEntries(host, share, prefix + path) }.getOrElse { emptyList() }
    }

    /** Writes this TV's viewing file (contract "viewing file"). */
    suspend fun write(path: String, bytes: ByteArray): Boolean = withContext(Dispatchers.IO) { shares.write(host, share, prefix + path, bytes) }
}
