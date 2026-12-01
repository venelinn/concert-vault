package app.concertvault.tv.data.nas

import android.net.Uri
import android.util.Base64
import app.concertvault.tv.data.NasCheck
import app.concertvault.tv.data.NasConnection
import app.concertvault.tv.data.httpClient
import java.io.IOException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody

/**
 * The NAS over WebDAV (spec 003, research N1): plain HTTP with Basic auth on the DSM WebDAV Server
 * package (port 5005 unless the address says otherwise). Paths are "<share>/<path>", unencoded.
 */
class NasClient(private val nas: NasConnection) {
    private val base = "http://" + nas.address.trim().trimEnd('/').let { if (':' in it) it else "$it:5005" } + "/"

    /** The Basic login header, for the player and every request. */
    val authHeader: Map<String, String> =
        mapOf("Authorization" to "Basic " + Base64.encodeToString("${nas.user}:${nas.password}".toByteArray(), Base64.NO_WRAP))

    /** Whether [url] is on this NAS. */
    fun owns(url: String): Boolean = url.startsWith(base)

    /** Absolute URL of "<share>/<path>" (each segment percent-encoded). */
    fun url(path: String): String = base + path.trim('/').split('/').joinToString("/") { Uri.encode(it) }

    /** A file in the sync folder ("manifest.json", "art/x.webp"). */
    fun syncUrl(path: String): String = url("${nas.syncFolder.trim('/')}/$path")

    /** The text of a file in the sync folder, or why not (404 → [NasCheck.NoCatalog]). */
    suspend fun syncText(path: String): Pair<String?, NasCheck> = withContext(Dispatchers.IO) {
        try {
            httpClient.newCall(Request.Builder().url(syncUrl(path)).apply { authHeader.forEach { (k, v) -> header(k, v) } }.build()).execute().use { r ->
                when (r.code) {
                    200 -> (r.body?.string()) to NasCheck.Ok
                    401 -> null to NasCheck.WrongLogin
                    403 -> null to NasCheck.NoFolder
                    404 -> null to NasCheck.NoCatalog
                    else -> null to NasCheck.Failed
                }
            }
        } catch (_: IOException) {
            null to NasCheck.Unreachable
        } catch (_: IllegalArgumentException) {
            null to NasCheck.Unreachable
        }
    }

    /** Downloads a file in the sync folder to [to] (via a temporary file); false on any failure. */
    suspend fun download(path: String, to: java.io.File): Boolean = withContext(Dispatchers.IO) {
        try {
            httpClient.newCall(Request.Builder().url(syncUrl(path)).apply { authHeader.forEach { (k, v) -> header(k, v) } }.build()).execute().use { r ->
                val body = r.body
                if (r.code != 200 || body == null) return@withContext false
                to.parentFile?.mkdirs()
                val tmp = java.io.File(to.path + ".part")
                tmp.outputStream().use { out -> body.byteStream().copyTo(out) }
                tmp.renameTo(to)
            }
        } catch (_: IOException) {
            false
        } catch (_: IllegalArgumentException) {
            false
        }
    }

    /**
     * One request (never retried: DSM blocks accounts after repeated failed logins, phase0-results.md):
     * can this login see the sync folder?
     */
    suspend fun check(): NasCheck = withContext(Dispatchers.IO) {
        val request = Request.Builder()
            .url(url(nas.syncFolder) + "/")
            .method("PROPFIND", "".toRequestBody())
            .header("Depth", "0")
            .apply { authHeader.forEach { (k, v) -> header(k, v) } }
            .build()
        try {
            httpClient.newCall(request).execute().use { r ->
                when (r.code) {
                    207, 200 -> NasCheck.Ok
                    401 -> NasCheck.WrongLogin
                    403, 404 -> NasCheck.NoFolder
                    else -> NasCheck.Failed
                }
            }
        } catch (_: IOException) {
            NasCheck.Unreachable
        } catch (_: IllegalArgumentException) {
            NasCheck.Unreachable // a malformed address
        }
    }
}
